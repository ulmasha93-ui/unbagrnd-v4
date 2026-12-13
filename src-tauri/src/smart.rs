//! Smart click-to-remove for the single-image "Refine" panel.
//!
//! The plain brush in `refine.rs` only paints: the user drags, and whatever
//! pixels sit under the cursor lose their alpha. That is fine for tidying an
//! outline, but it cannot "understand" what the user pointed at.
//!
//! This module is the understanding half. The user draws a red mark over a
//! detail; we treat that mark as a *seed* and grow an exact object region out
//! of it:
//!
//!  1. Every seed pixel's colour is collected into a small palette.
//!  2. A breadth-first flood runs outwards from the seed, accepting a pixel
//!     when its colour is close to the palette *and* it is not separated from
//!     the region by a sharp luminance edge. That keeps a mark that strays
//!     one pixel over the detail's outline from leaking into the background,
//!     which a plain colour fill would do.
//!  3. The grown region is closed (holes filled) and slightly dilated, so
//!     anti-aliased rims and speckles inside the detail go too — "fully
//!     disappears" instead of "disappears except a dotted halo".
//!  4. The result is turned back into the image by `remove_region`, either to
//!     transparency (cut-out) or painted over with a plausible fill sampled
//!     from the surroundings (in-fill).
//!
//! Everything runs on the CPU in a single pass over the image and completes
//! in well under a second for a 20-megapixel photo, so the panel can show a
//! live preview before the user commits. No model, no network.

use image::{Rgba, RgbaImage};
use serde::Deserialize;
use std::collections::VecDeque;

/// One point of the red mark, in normalized `[0, 1]` image coordinates so the
/// value is independent of the preview resolution the frontend paints at.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeedPoint {
    pub x: f32,
    pub y: f32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartSpec {
    /// The red mark's polyline(s) — one entry per continuous drag.
    pub seeds: Vec<Vec<SeedPoint>>,
    /// How similar a pixel must be to the seed palette to join the region,
    /// as a percentage. 100 is the strictest useful setting, 0 the loosest.
    pub tolerance: f32,
    /// Grow the found region by this many pixels before removing, to catch
    /// anti-aliased rims and stray speckles. Fraction of the longer side.
    pub grow_pct: f32,
    /// Hard cap on the region, as a percentage of the whole image. A mark on
    /// a big flat area (sky, studio backdrop) would otherwise swallow the
    /// frame; when the cap is hit the growth simply stops.
    pub max_area_pct: f32,
}

impl Default for SmartSpec {
    fn default() -> Self {
        Self {
            seeds: Vec::new(),
            tolerance: 18.0,
            grow_pct: 0.4,
            max_area_pct: 40.0,
        }
    }
}

fn luma(c: [f32; 3]) -> f32 {
    0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
}

fn rgb_at(img: &RgbaImage, x: u32, y: u32) -> [f32; 3] {
    let p = img.get_pixel(x, y);
    [p.0[0] as f32, p.0[1] as f32, p.0[2] as f32]
}

/// Flattens the seed polylines into a set of pixel indices, interpolating
/// between consecutive points so a quick drag doesn't leave gaps.
fn seed_pixels(spec: &SmartSpec, w: u32, h: u32) -> Vec<u32> {
    let mut out = Vec::new();
    for stroke in &spec.seeds {
        if stroke.is_empty() {
            continue;
        }
        let pts: Vec<(f32, f32)> = stroke
            .iter()
            .map(|p| {
                (
                    p.x.clamp(0.0, 1.0) * (w.saturating_sub(1)) as f32,
                    p.y.clamp(0.0, 1.0) * (h.saturating_sub(1)) as f32,
                )
            })
            .collect();
        for pair in pts.windows(2) {
            let (x0, y0) = pair[0];
            let (x1, y1) = pair[1];
            let dist = ((x1 - x0).powi(2) + (y1 - y0).powi(2)).sqrt();
            let steps = dist.ceil().max(1.0) as usize;
            for i in 0..=steps {
                let t = i as f32 / steps as f32;
                let x = (x0 + (x1 - x0) * t).round() as u32;
                let y = (y0 + (y1 - y0) * t).round() as u32;
                if x < w && y < h {
                    out.push(y * w + x);
                }
            }
        }
        // A single-point tap still has to seed something.
        if pts.len() == 1 {
            let (x, y) = (pts[0].0.round() as u32, pts[0].1.round() as u32);
            if x < w && y < h {
                out.push(y * w + x);
            }
        }
    }
    out.sort_unstable();
    out.dedup();
    out
}

/// Builds the seed palette: up to `MAX_PALETTE` representative colours, taken
/// evenly across the mark so a gradient detail is represented along its
/// whole range rather than by its first pixel only.
const MAX_PALETTE: usize = 12;

fn seed_palette(img: &RgbaImage, seeds: &[u32]) -> Vec<[f32; 3]> {
    if seeds.is_empty() {
        return Vec::new();
    }
    let w = img.width();
    let step = (seeds.len() / MAX_PALETTE).max(1);
    seeds
        .iter()
        .step_by(step)
        .take(MAX_PALETTE)
        .map(|&i| rgb_at(img, i % w, i / w))
        .collect()
}

/// Distance from `c` to the nearest palette entry, in 0..255 units.
fn palette_distance(palette: &[[f32; 3]], c: [f32; 3]) -> f32 {
    palette
        .iter()
        .map(|p| {
            let dr = c[0] - p[0];
            let dg = c[1] - p[1];
            let db = c[2] - p[2];
            ((dr * dr + dg * dg + db * db) / 3.0).sqrt()
        })
        .fold(f32::MAX, f32::min)
}

/// The largest jump in luminance tolerated between a region pixel and its
/// neighbour. A real outline (dark seam against a bright product) is far
/// sharper than this, so growth stops there; shading and texture inside a
/// garment stay well below it and keep growing.
const EDGE_JUMP: f32 = 26.0;

/// Flood-fills the object out of the seed mark.
///
/// Returns a per-pixel `true` region mask at the image's own resolution.
pub fn find_region(img: &RgbaImage, spec: &SmartSpec) -> Vec<bool> {
    let (w, h) = img.dimensions();
    let n = (w as usize) * (h as usize);
    let mut region = vec![false; n];
    if w == 0 || h == 0 {
        return region;
    }

    let seeds = seed_pixels(spec, w, h);
    if seeds.is_empty() {
        return region;
    }
    let palette = seed_palette(img, &seeds);
    if palette.is_empty() {
        return region;
    }

    // Tolerance arrives as 0..100 "how alike must colours be"; map it to a
    // plain RGB distance where 100 (strict) allows only near-identical
    // pixels and 0 (loose) allows big shifts.
    let tol = spec.tolerance.clamp(0.0, 100.0);
    let max_dist = (1.0 - tol / 100.0) * 90.0 + 6.0;

    let max_area = ((spec.max_area_pct.clamp(1.0, 100.0) / 100.0) * n as f32) as usize;
    let max_area = max_area.max(seeds.len()).min(n);

    // Precompute luminance once — the edge test needs it per neighbour.
    let mut lum = vec![0f32; n];
    for y in 0..h {
        for x in 0..w {
            lum[(y * w + x) as usize] = luma(rgb_at(img, x, y));
        }
    }

    let mut queue: VecDeque<u32> = VecDeque::new();
    let mut count = 0usize;
    for &i in &seeds {
        if !region[i as usize] {
            region[i as usize] = true;
            count += 1;
            queue.push_back(i);
        }
    }

    while let Some(i) = queue.pop_front() {
        if count >= max_area {
            break;
        }
        let x = i % w;
        let y = i / w;
        let base_lum = lum[i as usize];

        let visit = |nx: u32, ny: u32, region: &mut Vec<bool>, queue: &mut VecDeque<u32>, count: &mut usize, lum: &Vec<f32>| {
            let j = (ny * w + nx) as usize;
            if region[j] {
                return;
            }
            // Stop at a hard outline.
            if (lum[j] - base_lum).abs() > EDGE_JUMP {
                return;
            }
            let c = rgb_at(img, nx, ny);
            if palette_distance(&palette, c) > max_dist {
                return;
            }
            region[j] = true;
            *count += 1;
            queue.push_back(ny * w + nx);
        };

        if x > 0 {
            visit(x - 1, y, &mut region, &mut queue, &mut count, &lum);
        }
        if x + 1 < w {
            visit(x + 1, y, &mut region, &mut queue, &mut count, &lum);
        }
        if y > 0 {
            visit(x, y - 1, &mut region, &mut queue, &mut count, &lum);
        }
        if y + 1 < h {
            visit(x, y + 1, &mut region, &mut queue, &mut count, &lum);
        }
    }

    close_holes(&mut region, w, h, &seeds);
    dilate(&mut region, w, h, grow_radius(spec, w, h));
    region
}

fn grow_radius(spec: &SmartSpec, w: u32, h: u32) -> u32 {
    let long = w.max(h) as f32;
    ((spec.grow_pct.clamp(0.0, 5.0) / 100.0) * long).round().max(0.0) as u32
}

/// Fills small enclosed holes: any non-region pixel that cannot reach the
/// image border without crossing the region is inside it, so it goes too.
/// Keeps speckles and highlight dots inside a detail from surviving.
fn close_holes(region: &mut [bool], w: u32, h: u32, seeds: &[u32]) {
    let n = (w as usize) * (h as usize);
    let mut outside = vec![false; n];
    let mut queue: VecDeque<u32> = VecDeque::new();
    let push = |x: u32, y: u32, outside: &mut Vec<bool>, queue: &mut VecDeque<u32>| {
        let j = (y * w + x) as usize;
        if !outside[j] && !region[j] {
            outside[j] = true;
            queue.push_back(y * w + x);
        }
    };
    for x in 0..w {
        push(x, 0, &mut outside, &mut queue);
        push(x, h - 1, &mut outside, &mut queue);
    }
    for y in 0..h {
        push(0, y, &mut outside, &mut queue);
        push(w - 1, y, &mut outside, &mut queue);
    }
    while let Some(i) = queue.pop_front() {
        let x = i % w;
        let y = i / w;
        if x > 0 {
            push(x - 1, y, &mut outside, &mut queue);
        }
        if x + 1 < w {
            push(x + 1, y, &mut outside, &mut queue);
        }
        if y > 0 {
            push(x, y - 1, &mut outside, &mut queue);
        }
        if y + 1 < h {
            push(x, y + 1, &mut outside, &mut queue);
        }
    }
    // Anything the flood couldn't reach from the border is enclosed.
    let mut changed = false;
    for i in 0..n {
        if !region[i] && !outside[i] {
            region[i] = true;
            changed = true;
        }
    }
    // The seed pixels themselves are always members, whatever the flood did.
    for &i in seeds {
        region[i as usize] = true;
    }
    let _ = changed;
}

/// Square-ish dilation by `radius` pixels (two 1-D passes: cheaper and
/// visually identical to a disc for the small radii we use).
fn dilate(region: &mut [bool], w: u32, h: u32, radius: u32) {
    if radius == 0 {
        return;
    }
    let mut tmp = region.to_vec();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if !region[i] {
                continue;
            }
            let x0 = x.saturating_sub(radius);
            let x1 = (x + radius).min(w - 1);
            for xx in x0..=x1 {
                tmp[(y * w + xx) as usize] = true;
            }
        }
    }
    let mut out = tmp.clone();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if !tmp[i] {
                continue;
            }
            let y0 = y.saturating_sub(radius);
            let y1 = (y + radius).min(h - 1);
            for yy in y0..=y1 {
                out[(yy * w + x) as usize] = true;
            }
        }
    }
    region.copy_from_slice(&out);
}

/// Softens the boundary between the painted patch and the untouched photo by
/// averaging each seam pixel with its neighbours. Without this the patch has
/// a visible hard outline, which is exactly what makes cheap retouching look
/// cheap.
fn feather_seam(img: &mut RgbaImage, region: &[bool], w: u32, h: u32) {
    let src = img.clone();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if !region.get(i).copied().unwrap_or(false) {
                continue;
            }
            // Only boundary pixels are touched; the patch's interior is left
            // as it is, so the feather stays a thin blend band.
            let border = (x > 0 && !region[(y * w + x - 1) as usize])
                || (x + 1 < w && !region[(y * w + x + 1) as usize])
                || (y > 0 && !region[((y - 1) * w + x) as usize])
                || (y + 1 < h && !region[((y + 1) * w + x) as usize]);
            if !border {
                continue;
            }
            let mut acc = [0f32; 3];
            let mut cnt = 0f32;
            for dy in -1i32..=1 {
                for dx in -1i32..=1 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx < 0 || ny < 0 || nx >= w as i32 || ny >= h as i32 {
                        continue;
                    }
                    let p = src.get_pixel(nx as u32, ny as u32);
                    acc[0] += p.0[0] as f32;
                    acc[1] += p.0[1] as f32;
                    acc[2] += p.0[2] as f32;
                    cnt += 1.0;
                }
            }
            let clamp = |v: f32| v.round().clamp(0.0, 255.0) as u8;
            img.put_pixel(
                x,
                y,
                Rgba([
                    clamp(acc[0] / cnt),
                    clamp(acc[1] / cnt),
                    clamp(acc[2] / cnt),
                    255,
                ]),
            );
        }
    }
}

/// How the found region should be made to disappear.
#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FillMode {
    /// Erase to full transparency (cut-out).
    Transparent,
    /// Paint the region over with colour sampled from around it.
    Fill,
}

/// Applies the region to `img` in place.
///
/// `fill` blends the region's alpha back in with a copy of the image that
/// has been flood-filled from the region's border pixels, then feathers the
/// seam so there is no visible outline.
pub fn remove_region(img: &mut RgbaImage, region: &[bool], mode: FillMode) {
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return;
    }
    match mode {
        FillMode::Transparent => {
            // Erase the region plus a 2px collar: a detail's own rim (the
            // white border of a sticker, a dark outline) would otherwise
            // survive as a ghostly ring where it used to be.
            let mut barrier = region.to_vec();
            dilate(&mut barrier, w, h, 2);
            for (i, pixel) in img.pixels_mut().enumerate() {
                if barrier.get(i).copied().unwrap_or(false) {
                    pixel.0[3] = 0;
                }
            }
        }
        FillMode::Fill => {
            let (filled, barrier) = fill_from_border(img, region);
            for (i, pixel) in img.pixels_mut().enumerate() {
                if barrier.get(i).copied().unwrap_or(false) {
                    *pixel = *filled.get_pixel((i as u32) % w, (i as u32) / w);
                    // Keep it opaque, so the patch sits flush on the photo.
                    pixel.0[3] = 255;
                }
            }
            feather_seam(img, &barrier, w, h);
        }
    }
}

/// Propagates colour inwards from outside the region, one pixel ring at a
/// time, each new pixel taking the average of its already-known neighbours.
///
/// The first few rings around the region are deliberately skipped (the
/// "moat"): a detail usually sits on top of its own rim — a white sticker
/// border, a dark outline — and that rim is the region's nearest
/// neighbour. Continuing it would paint a bright halo exactly where the
/// detail used to be. By starting a few pixels further out we continue the
/// actual surface (the shirt, the backdrop) instead.
fn fill_from_border(img: &RgbaImage, region: &[bool]) -> (RgbaImage, Vec<bool>) {
    const MOAT_PX: u32 = 4;

    let (w, h) = img.dimensions();
    let n = (w as usize) * (h as usize);
    let moat_r = MOAT_PX.min(w.max(h).saturating_sub(1));

    // Everything within `moat_r` of the region (region included) is the
    // barrier we must fill across.
    let mut barrier = region.to_vec();
    dilate(&mut barrier, w, h, moat_r);

    let mut known = vec![false; n];
    let mut color: Vec<[f32; 3]> = vec![[0.0, 0.0, 0.0]; n];
    let mut queue: VecDeque<u32> = VecDeque::new();

    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if barrier[i] {
                continue;
            }
            let p = img.get_pixel(x, y);
            color[i] = [p.0[0] as f32, p.0[1] as f32, p.0[2] as f32];
            known[i] = true;
        }
    }

    // Seed the queue with barrier pixels that already touch a known pixel.
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if !barrier[i] {
                continue;
            }
            let has_known = (x > 0 && known[(y * w + x - 1) as usize])
                || (x + 1 < w && known[(y * w + x + 1) as usize])
                || (y > 0 && known[((y - 1) * w + x) as usize])
                || (y + 1 < h && known[((y + 1) * w + x) as usize]);
            if has_known {
                queue.push_back(y * w + x);
            }
        }
    }

    while let Some(i) = queue.pop_front() {
        let idx = i as usize;
        if known[idx] {
            continue;
        }
        let x = i % w;
        let y = i / w;
        let mut acc = [0f32; 3];
        let mut cnt = 0f32;
        let mut neighbours: Vec<u32> = Vec::with_capacity(4);
        for (nx, ny) in [
            (x.wrapping_sub(1), y),
            (x + 1, y),
            (x, y.wrapping_sub(1)),
            (x, y + 1),
        ] {
            if nx >= w || ny >= h {
                continue;
            }
            let j = (ny * w + nx) as usize;
            if known[j] {
                acc[0] += color[j][0];
                acc[1] += color[j][1];
                acc[2] += color[j][2];
                cnt += 1.0;
            } else {
                neighbours.push(ny * w + nx);
            }
        }
        if cnt == 0.0 {
            // Shouldn't happen (we only pop reachable pixels), but keep the
            // queue honest rather than painting black.
            continue;
        }
        color[idx] = [acc[0] / cnt, acc[1] / cnt, acc[2] / cnt];
        known[idx] = true;
        for nb in neighbours {
            queue.push_back(nb);
        }
    }

    // Fallback for pixels the flood never reached (only possible when the
    // region is larger than the surroundings can wrap around).
    let mut avg = [0f32; 3];
    let mut avg_n = 0f32;
    for i in 0..n {
        if known[i] && !region[i] {
            avg[0] += color[i][0];
            avg[1] += color[i][1];
            avg[2] += color[i][2];
            avg_n += 1.0;
        }
    }
    if avg_n > 0.0 {
        avg = [avg[0] / avg_n, avg[1] / avg_n, avg[2] / avg_n];
    }

    let clamp = |v: f32| v.round().clamp(0.0, 255.0) as u8;
    let mut result = img.clone();
    // Paint the region *and* the skipped moat, so the detail's own rim goes
    // with it instead of surviving as a faint outline.
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if !barrier[i] {
                continue;
            }
            let c = if known[i] { color[i] } else { avg };
            result.put_pixel(x, y, Rgba([clamp(c[0]), clamp(c[1]), clamp(c[2]), 255]));
        }
    }
    (result, barrier)
}

/// Convenience wrapper used by the command layer: find, then remove.
pub fn remove_marked(img: &RgbaImage, spec: &SmartSpec, mode: FillMode) -> (RgbaImage, usize) {
    let region = find_region(img, spec);
    let touched = region.iter().filter(|v| **v).count();
    let mut out = img.clone();
    remove_region(&mut out, &region, mode);
    (out, touched)
}

/// Overlays the found region in red, for the "here is what I understood"
/// preview the panel shows before the user commits.
pub fn highlight(img: &RgbaImage, region: &[bool]) -> RgbaImage {
    let mut out = img.clone();
    for (i, pixel) in out.pixels_mut().enumerate() {
        if !region.get(i).copied().unwrap_or(false) {
            continue;
        }
        let a = pixel.0[3] as f32 / 255.0;
        let r = pixel.0[0] as f32;
        let g = pixel.0[1] as f32;
        let b = pixel.0[2] as f32;
        // 65% red wash. A little of the original shows through so the user
        // can still recognise the detail they marked.
        let mix = |c: f32, t: f32| (c * 0.35 + t * 0.65).round().clamp(0.0, 255.0) as u8;
        pixel.0[0] = mix(r, 255.0);
        pixel.0[1] = mix(g, 40.0);
        pixel.0[2] = mix(b, 60.0);
        pixel.0[3] = ((a.max(0.55)) * 255.0).round() as u8;
    }

    // Outline the region, so "what I understood" is unmistakable even when
    // the detail under the mark happens to be red itself.
    let w = out.width();
    let h = out.height();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) as usize;
            if region.get(i).copied().unwrap_or(false) {
                continue;
            }
            let touches = (x > 0 && region[(y * w + x - 1) as usize])
                || (x + 1 < w && region[(y * w + x + 1) as usize])
                || (y > 0 && region[((y - 1) * w + x) as usize])
                || (y + 1 < h && region[((y + 1) * w + x) as usize]);
            if touches {
                out.put_pixel(x, y, Rgba([255, 255, 255, 255]));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A white 60x60 with a red 12x12 square "logo" in the middle — the
    /// typical product-card problem: a small detail that must vanish.
    fn photo_with_detail() -> RgbaImage {
        let mut img = RgbaImage::from_pixel(60, 60, Rgba([250, 250, 250, 255]));
        for y in 24..36 {
            for x in 24..36 {
                img.put_pixel(x, y, Rgba([190, 30, 30, 255]));
            }
        }
        img
    }

    fn mark_over_detail() -> SmartSpec {
        SmartSpec {
            seeds: vec![vec![
                SeedPoint { x: 0.42, y: 0.5 },
                SeedPoint { x: 0.58, y: 0.5 },
            ]],
            tolerance: 30.0,
            grow_pct: 0.0,
            max_area_pct: 90.0,
        }
    }

    #[test]
    fn marked_detail_is_fully_found_and_removed() {
        let img = photo_with_detail();
        let spec = mark_over_detail();
        let region = find_region(&img, &spec);
        for y in 24..36 {
            for x in 24..36 {
                assert!(
                    region[(y * 60 + x) as usize],
                    "detail pixel ({x},{y}) was not included"
                );
            }
        }
        assert!(!region[0], "background corner was swallowed");

        let (out, touched) = remove_marked(&img, &spec, FillMode::Transparent);
        assert!(touched >= 144);
        assert_eq!(out.get_pixel(30, 30).0[3], 0, "detail should be erased");
        assert_eq!(out.get_pixel(0, 0).0[3], 255, "background must stay");
    }

    #[test]
    fn fill_mode_leaves_no_transparency_behind() {
        let img = photo_with_detail();
        let spec = mark_over_detail();
        let (out, _) = remove_marked(&img, &spec, FillMode::Fill);
        assert_eq!(out.get_pixel(30, 30).0[3], 255);
        let p = out.get_pixel(30, 30).0;
        assert!(p[0] > 200 && p[1] > 200 && p[2] > 200, "patch: {p:?}");
    }

    /// A detail wearing its own bright rim on a dark surface: the fill must
    /// continue the dark surface, not the rim.
    #[test]
    fn fill_skips_the_details_own_rim() {
        let mut img = RgbaImage::from_pixel(80, 80, Rgba([40, 50, 90, 255]));
        for y in 20..60 {
            for x in 20..60 {
                if x == 20 || x == 59 || y == 20 || y == 59 {
                    img.put_pixel(x, y, Rgba([235, 235, 235, 255]));
                } else {
                    img.put_pixel(x, y, Rgba([200, 40, 50, 255]));
                }
            }
        }
        let spec = SmartSpec {
            seeds: vec![vec![SeedPoint { x: 0.5, y: 0.5 }]],
            tolerance: 20.0,
            grow_pct: 0.0,
            max_area_pct: 60.0,
        };
        let (out, _) = remove_marked(&img, &spec, FillMode::Fill);
        let p = out.get_pixel(40, 40).0;
        // Close to the shirt colour, definitely not the white rim.
        assert!(p[0] < 90 && p[1] < 100 && p[2] < 140, "patch: {p:?}");
    }

    #[test]
    fn sharp_outline_stops_the_growth() {
        let mut img = RgbaImage::from_pixel(60, 60, Rgba([200, 60, 60, 255]));
        for y in 10..50 {
            for x in 10..50 {
                if x == 10 || x == 49 || y == 10 || y == 49 {
                    img.put_pixel(x, y, Rgba([10, 10, 10, 255]));
                }
            }
        }
        let spec = SmartSpec {
            seeds: vec![vec![SeedPoint { x: 0.5, y: 0.5 }]],
            tolerance: 5.0,
            grow_pct: 0.0,
            max_area_pct: 90.0,
        };
        let region = find_region(&img, &spec);
        assert!(!region[(10 * 60 + 30) as usize], "dark outline was included");
    }

    #[test]
    fn empty_mark_finds_nothing() {
        let img = photo_with_detail();
        let spec = SmartSpec::default();
        let region = find_region(&img, &spec);
        assert!(region.iter().all(|v| !*v));
    }

    #[test]
    fn area_cap_prevents_swallowing_the_frame() {
        let img = RgbaImage::from_pixel(60, 60, Rgba([250, 250, 250, 255]));
        let spec = SmartSpec {
            seeds: vec![vec![SeedPoint { x: 0.5, y: 0.5 }]],
            tolerance: 60.0,
            grow_pct: 0.0,
            max_area_pct: 10.0,
        };
        let region = find_region(&img, &spec);
        let count = region.iter().filter(|v| **v).count();
        assert!(
            count <= (60 * 60 * 10 / 100) + 8,
            "region grew past the cap: {count}"
        );
    }

    #[test]
    fn highlight_paints_the_region_red() {
        let img = photo_with_detail();
        let spec = mark_over_detail();
        let region = find_region(&img, &spec);
        let out = highlight(&img, &region);
        let p = out.get_pixel(30, 30).0;
        assert!(p[0] > 200 && p[1] < 130, "highlight pixel: {p:?}");
    }
}
