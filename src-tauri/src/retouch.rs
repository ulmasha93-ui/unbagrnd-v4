//! Manual, mask-first retouching for the single-image Refine editor.
//!
//! This deliberately does not guess which pixels belong to an object. The
//! user paints the removal mask, can erase mistakes from it, previews the
//! result, and only then commits it. The two local fill modes are transparent
//! removal (for a cut-out) and a user-sampled clone patch (for a nearby
//! surface). No model, network request, or automatic mask growth is involved.

use image::{Rgba, RgbaImage};
use serde::Deserialize;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetouchPoint {
    /// Fraction of the image width, in 0..1.
    pub x: f32,
    /// Fraction of the image height, in 0..1.
    pub y: f32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaskStroke {
    pub points: Vec<RetouchPoint>,
    /// Brush radius as a fraction of the image's longer side.
    pub radius: f32,
    /// `true` subtracts from the accumulated mask; otherwise it adds to it.
    pub erase: bool,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FillMode {
    /// Remove the selected pixels to transparency. Best for a cut-out PNG.
    Transparent,
    /// Copy from a manually sampled point, translated to the mask's centroid.
    Clone,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetouchSpec {
    pub strokes: Vec<MaskStroke>,
    pub fill_mode: FillMode,
    /// In clone mode, this point is the donor location corresponding to the
    /// center of the painted mask. It is ignored in transparent mode.
    pub sample_point: Option<RetouchPoint>,
}

/// Rasterizes add/erase strokes to a soft mask. The selection follows the
/// user's strokes exactly: it is not expanded or grown by image content.
pub fn rasterize_mask(strokes: &[MaskStroke], w: u32, h: u32) -> Vec<f32> {
    let n = (w as usize).saturating_mul(h as usize);
    let mut mask = vec![0.0f32; n];
    if w == 0 || h == 0 {
        return mask;
    }

    let long_side = w.max(h) as f32;
    for stroke in strokes {
        if stroke.points.is_empty() || !stroke.radius.is_finite() {
            continue;
        }
        let radius = (stroke.radius.clamp(0.0001, 0.25) * long_side).max(0.75);
        // A narrow antialiased edge avoids a hard cut, while keeping the mask
        // crisp enough for thin rails, hangers, and clamps.
        let feather = (radius * 0.12).clamp(1.0, 5.0);
        let points: Vec<(f32, f32)> = stroke
            .points
            .iter()
            .map(|p| {
                (
                    p.x.clamp(0.0, 1.0) * w.saturating_sub(1) as f32,
                    p.y.clamp(0.0, 1.0) * h.saturating_sub(1) as f32,
                )
            })
            .collect();
        let segments: Vec<(f32, f32, f32, f32)> = if points.len() == 1 {
            vec![(points[0].0, points[0].1, points[0].0, points[0].1)]
        } else {
            points
                .windows(2)
                .map(|pair| (pair[0].0, pair[0].1, pair[1].0, pair[1].1))
                .collect()
        };

        for (x0, y0, x1, y1) in segments {
            let pad = radius + feather;
            let min_x = (x0.min(x1) - pad).floor().max(0.0) as u32;
            let max_x = (x0.max(x1) + pad).ceil().min(w.saturating_sub(1) as f32) as u32;
            let min_y = (y0.min(y1) - pad).floor().max(0.0) as u32;
            let max_y = (y0.max(y1) + pad).ceil().min(h.saturating_sub(1) as f32) as u32;
            if min_x > max_x || min_y > max_y {
                continue;
            }

            let dx = x1 - x0;
            let dy = y1 - y0;
            let len_sq = dx * dx + dy * dy;
            for y in min_y..=max_y {
                for x in min_x..=max_x {
                    let px = x as f32 + 0.5;
                    let py = y as f32 + 0.5;
                    let t = if len_sq > 0.0 {
                        (((px - x0) * dx + (py - y0) * dy) / len_sq).clamp(0.0, 1.0)
                    } else {
                        0.0
                    };
                    let cx = x0 + t * dx;
                    let cy = y0 + t * dy;
                    let dist = ((px - cx).powi(2) + (py - cy).powi(2)).sqrt();
                    let coverage = if dist <= radius {
                        1.0
                    } else if dist < radius + feather {
                        let edge = ((radius + feather - dist) / feather).clamp(0.0, 1.0);
                        // Smoothstep gives a softer antialias than a linear
                        // ramp without blurring far into the garment.
                        edge * edge * (3.0 - 2.0 * edge)
                    } else {
                        0.0
                    };
                    if coverage <= 0.0 {
                        continue;
                    }
                    let idx = (y * w + x) as usize;
                    if stroke.erase {
                        mask[idx] *= 1.0 - coverage;
                    } else if coverage > mask[idx] {
                        mask[idx] = coverage;
                    }
                }
            }
        }
    }
    mask
}

/// Applies a mask-first retouch pass and returns the edited image plus the
/// number of selected pixels. Errors are explicit when a clone sample would
/// copy from the mask itself or beyond the image bounds; no guessed fallback
/// is substituted.
pub fn apply(img: &RgbaImage, spec: &RetouchSpec) -> Result<(RgbaImage, usize), String> {
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return Err("the image has no pixels".to_string());
    }
    let mask = rasterize_mask(&spec.strokes, w, h);
    let selected = mask.iter().filter(|&&v| v > 0.01).count();
    if selected == 0 {
        return Err("paint a selection first".to_string());
    }

    match spec.fill_mode {
        FillMode::Transparent => {
            let mut out = img.clone();
            for (i, pixel) in out.pixels_mut().enumerate() {
                let coverage = mask[i].clamp(0.0, 1.0);
                if coverage <= 0.0 {
                    continue;
                }
                pixel.0[3] = (pixel.0[3] as f32 * (1.0 - coverage))
                    .round()
                    .clamp(0.0, 255.0) as u8;
            }
            Ok((out, selected))
        }
        FillMode::Clone => apply_clone(img, &mask, selected, spec.sample_point.as_ref()),
    }
}

fn apply_clone(
    img: &RgbaImage,
    mask: &[f32],
    selected: usize,
    sample: Option<&RetouchPoint>,
) -> Result<(RgbaImage, usize), String> {
    let (w, h) = img.dimensions();
    let sample = sample.ok_or_else(|| "choose a clean clone source first".to_string())?;
    if !sample.x.is_finite()
        || !sample.y.is_finite()
        || !(0.0..=1.0).contains(&sample.x)
        || !(0.0..=1.0).contains(&sample.y)
    {
        return Err("the clone source is outside the image".to_string());
    }

    let mut total = 0.0f64;
    let mut sum_x = 0.0f64;
    let mut sum_y = 0.0f64;
    for y in 0..h {
        for x in 0..w {
            let coverage = mask[(y * w + x) as usize];
            if coverage <= 0.0 {
                continue;
            }
            let weight = coverage as f64;
            total += weight;
            sum_x += x as f64 * weight;
            sum_y += y as f64 * weight;
        }
    }
    if total <= 0.0 {
        return Err("paint a selection first".to_string());
    }
    let center_x = (sum_x / total) as f32;
    let center_y = (sum_y / total) as f32;
    let sample_x = sample.x * w.saturating_sub(1) as f32;
    let sample_y = sample.y * h.saturating_sub(1) as f32;
    let sample_ix = sample_x.round().clamp(0.0, w.saturating_sub(1) as f32) as u32;
    let sample_iy = sample_y.round().clamp(0.0, h.saturating_sub(1) as f32) as u32;
    if mask[(sample_iy * w + sample_ix) as usize] > 0.01 {
        return Err("the clone source is inside the selection; choose a clean area".to_string());
    }

    let offset_x = sample_x - center_x;
    let offset_y = sample_y - center_y;
    let mut outside_weight = 0.0f64;
    let mut overlap_weight = 0.0f64;
    for y in 0..h {
        for x in 0..w {
            let coverage = mask[(y * w + x) as usize];
            if coverage <= 0.01 {
                continue;
            }
            let sx = x as f32 + offset_x;
            let sy = y as f32 + offset_y;
            let weight = coverage as f64;
            if sx < 0.0 || sy < 0.0 || sx > (w - 1) as f32 || sy > (h - 1) as f32 {
                outside_weight += weight;
                continue;
            }
            let source_ix = sx.round() as u32;
            let source_iy = sy.round() as u32;
            if mask[(source_iy * w + source_ix) as usize] > 0.01 {
                overlap_weight += weight;
            }
        }
    }
    // Failing early is safer than silently leaving a sliver of the object or
    // copying its own pixels back into the selected area.
    if outside_weight / total > 0.005 {
        return Err("the clone patch would extend beyond the image; choose a source closer to the selection".to_string());
    }
    if overlap_weight / total > 0.005 {
        return Err("the clone patch overlaps the selection; choose a clean source farther from the object".to_string());
    }

    let mut out = img.clone();
    for y in 0..h {
        for x in 0..w {
            let idx = (y * w + x) as usize;
            let coverage = mask[idx].clamp(0.0, 1.0);
            if coverage <= 0.0 {
                continue;
            }
            let sx = x as f32 + offset_x;
            let sy = y as f32 + offset_y;
            // At most a tiny antialiased fringe can lie outside the image.
            // Leave that fringe unchanged instead of sampling a clamped edge.
            if sx < 0.0 || sy < 0.0 || sx > (w - 1) as f32 || sy > (h - 1) as f32 {
                continue;
            }
            let source = sample_bilinear(img, sx, sy);
            let dst = *img.get_pixel(x, y);
            out.put_pixel(x, y, blend_premultiplied(dst, source, coverage));
        }
    }
    Ok((out, selected))
}

fn sample_bilinear(img: &RgbaImage, x: f32, y: f32) -> Rgba<u8> {
    let (w, h) = img.dimensions();
    let x0 = x.floor().clamp(0.0, (w - 1) as f32) as u32;
    let y0 = y.floor().clamp(0.0, (h - 1) as f32) as u32;
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let tx = (x - x0 as f32).clamp(0.0, 1.0);
    let ty = (y - y0 as f32).clamp(0.0, 1.0);
    let p00 = img.get_pixel(x0, y0).0;
    let p10 = img.get_pixel(x1, y0).0;
    let p01 = img.get_pixel(x0, y1).0;
    let p11 = img.get_pixel(x1, y1).0;
    let mut out = [0u8; 4];
    for c in 0..4 {
        let top = p00[c] as f32 * (1.0 - tx) + p10[c] as f32 * tx;
        let bottom = p01[c] as f32 * (1.0 - tx) + p11[c] as f32 * tx;
        out[c] = (top * (1.0 - ty) + bottom * ty).round().clamp(0.0, 255.0) as u8;
    }
    Rgba(out)
}

fn blend_premultiplied(dst: Rgba<u8>, src: Rgba<u8>, t: f32) -> Rgba<u8> {
    let t = t.clamp(0.0, 1.0);
    let dst_a = dst.0[3] as f32 / 255.0;
    let src_a = src.0[3] as f32 / 255.0;
    let out_a = dst_a * (1.0 - t) + src_a * t;
    if out_a <= f32::EPSILON {
        return Rgba([0, 0, 0, 0]);
    }
    let mut out = [0u8; 4];
    for c in 0..3 {
        let premult = dst.0[c] as f32 * dst_a * (1.0 - t) + src.0[c] as f32 * src_a * t;
        out[c] = (premult / out_a).round().clamp(0.0, 255.0) as u8;
    }
    out[3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
    Rgba(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(x: f32, y: f32) -> RetouchPoint {
        RetouchPoint { x, y }
    }

    fn stroke(points: Vec<RetouchPoint>, radius: f32, erase: bool) -> MaskStroke {
        MaskStroke { points, radius, erase }
    }

    fn spec(strokes: Vec<MaskStroke>, fill_mode: FillMode, sample_point: Option<RetouchPoint>) -> RetouchSpec {
        RetouchSpec { strokes, fill_mode, sample_point }
    }

    #[test]
    fn transparent_removal_changes_only_the_painted_alpha() {
        let img = RgbaImage::from_pixel(40, 32, Rgba([40, 80, 120, 210]));
        let mark = stroke(vec![point(0.5, 0.5)], 0.12, false);
        let (out, count) = apply(&img, &spec(vec![mark], FillMode::Transparent, None)).unwrap();
        assert!(count > 1);
        assert_eq!(out.get_pixel(20, 16).0[3], 0);
        assert_eq!(out.get_pixel(20, 16).0[..3], [40, 80, 120]);
        assert_eq!(out.get_pixel(0, 0), img.get_pixel(0, 0));
    }

    #[test]
    fn mask_eraser_removes_only_the_part_it_crosses() {
        let strokes = vec![
            stroke(vec![point(0.5, 0.5)], 0.3, false),
            stroke(vec![point(0.5, 0.5)], 0.12, true),
        ];
        let mask = rasterize_mask(&strokes, 40, 40);
        assert!(mask[(20 * 40 + 20) as usize] < 0.01);
        assert!(mask[(20 * 40 + 28) as usize] > 0.9);
    }

    #[test]
    fn clone_uses_the_sampled_offset_and_leaves_unmarked_pixels_alone() {
        let img = RgbaImage::from_fn(64, 64, |x, y| {
            Rgba([(x * 3) as u8, (y * 3) as u8, 90, 255])
        });
        let target = point(40.5 / 64.0, 32.5 / 64.0);
        let sample = point(20.5 / 64.0, 32.5 / 64.0);
        let mark = stroke(vec![target], 5.0 / 64.0, false);
        let (out, _) = apply(&img, &spec(vec![mark], FillMode::Clone, Some(sample))).unwrap();
        let copied = out.get_pixel(40, 32);
        let donor = img.get_pixel(20, 32);
        for channel in 0..3 {
            assert!(
                (copied.0[channel] as i16 - donor.0[channel] as i16).abs() <= 2,
                "clone channel {channel} drifted too far: {:?} vs {:?}",
                copied.0,
                donor.0
            );
        }
        assert_eq!(copied.0[3], donor.0[3]);
        assert_eq!(out.get_pixel(2, 2), img.get_pixel(2, 2));
    }

    #[test]
    fn clone_refuses_a_sample_inside_the_mask() {
        let img = RgbaImage::from_pixel(32, 32, Rgba([10, 20, 30, 255]));
        let mark = stroke(vec![point(0.5, 0.5)], 0.15, false);
        let result = apply(
            &img,
            &spec(vec![mark], FillMode::Clone, Some(point(0.5, 0.5))),
        );
        assert!(result.unwrap_err().contains("inside the selection"));
    }

    #[test]
    fn clone_refuses_when_the_translated_patch_overlaps_the_mask() {
        let img = RgbaImage::from_pixel(64, 64, Rgba([10, 20, 30, 255]));
        let mark = stroke(vec![point(0.5, 0.5)], 0.16, false);
        let result = apply(
            &img,
            &spec(vec![mark], FillMode::Clone, Some(point(0.72, 0.5))),
        );
        assert!(result.unwrap_err().contains("overlaps the selection"));
    }

    #[test]
    fn empty_mask_is_rejected_without_editing() {
        let img = RgbaImage::from_pixel(16, 16, Rgba([1, 2, 3, 255]));
        let result = apply(&img, &spec(Vec::new(), FillMode::Transparent, None));
        assert!(result.unwrap_err().contains("paint a selection"));
    }
}
