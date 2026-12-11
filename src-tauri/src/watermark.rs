//! On-device watermarks for a finished canvas: a text stamp (with an optional
//! logo image next to it) or a single logo image, optionally tiled across the
//! whole picture. Pure pixel work on an RGBA canvas, exactly like the rest of
//! the compositing in [`crate::background`] - no fonts are downloaded, the
//! glyphs are a compact built-in bitmap so the app stays offline-only.

use base64::Engine;
use image::{Rgba, RgbaImage};
use serde::Deserialize;

/// Watermark placement on the canvas.
#[derive(Clone, Deserialize, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct WatermarkSpec {
    /// Stamp text. Ignored when empty and `data_url` is set (logo only).
    pub text: String,
    /// Optional logo: data URL (`data:image/png;base64,...`) or raw base64.
    pub data_url: Option<String>,
    /// `#rrggbb` text/logo tint; `None` keeps the logo's own colors and
    /// draws the text in white.
    pub color_hex: Option<String>,
    /// Opacity of the whole stamp, 0-100.
    pub opacity: u8,
    /// Stamp height as a percentage of the canvas height, 1-40.
    pub size_pct: f32,
    /// One of `bottom-right`, `bottom-left`, `top-right`, `top-left`, `center`.
    pub position: String,
    /// Margin from the canvas edge, as a percentage of the canvas' shorter
    /// side (0-25).
    pub margin_pct: f32,
    /// Repeat the stamp across the whole picture (a "tiled" watermark).
    pub tile: bool,
    /// Tile angle in degrees (-45..45) for a classic diagonal tiling.
    pub tile_angle_deg: f32,
}

impl Default for WatermarkSpec {
    fn default() -> Self {
        Self {
            text: String::new(),
            data_url: None,
            color_hex: None,
            opacity: 40,
            size_pct: 6.0,
            position: "bottom-right".to_string(),
            margin_pct: 3.0,
            tile: false,
            tile_angle_deg: -20.0,
        }
    }
}

impl WatermarkSpec {
    pub fn is_empty(&self) -> bool {
        self.text.trim().is_empty() && self.data_url.as_deref().unwrap_or("").trim().is_empty()
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.opacity > 100 {
            return Err(format!("watermark opacity must be 0-100 (got {})", self.opacity));
        }
        if !(1.0..=40.0).contains(&self.size_pct) || self.size_pct.is_nan() {
            return Err(format!(
                "watermark size must be 1-40% of the image height (got {})",
                self.size_pct
            ));
        }
        if !(0.0..=25.0).contains(&self.margin_pct) || self.margin_pct.is_nan() {
            return Err(format!("watermark margin must be 0-25% (got {})", self.margin_pct));
        }
        match self.position.as_str() {
            "bottom-right" | "bottom-left" | "top-right" | "top-left" | "center" => Ok(()),
            other => Err(format!("unknown watermark position \"{other}\"")),
        }
    }
}

/// 5x7 bitmap glyphs for the characters a product watermark needs: ASCII
/// letters, digits and a little punctuation. Each row is one byte, the low
/// five bits left-to-right.
const GLYPH_W: usize = 5;
const GLYPH_H: usize = 7;

#[rustfmt::skip]
fn glyph(c: char) -> Option<[u8; GLYPH_H]> {
    let g = match c.to_ascii_uppercase() {
        'A' => [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'B' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
        'C' => [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
        'D' => [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
        'E' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
        'F' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
        'G' => [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
        'H' => [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'I' => [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        'J' => [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
        'K' => [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
        'L' => [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
        'M' => [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
        'N' => [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
        'O' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'P' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
        'Q' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
        'R' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
        'S' => [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
        'T' => [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
        'U' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'V' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
        'W' => [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
        'X' => [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
        'Y' => [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
        'Z' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
        '0' => [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
        '1' => [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        '2' => [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
        '3' => [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
        '4' => [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
        '5' => [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
        '6' => [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
        '7' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
        '8' => [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
        '9' => [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
        '.' => [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
        ',' => [0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b00100, 0b01000],
        ':' => [0b00000, 0b01100, 0b01100, 0b00000, 0b01100, 0b01100, 0b00000],
        '-' => [0b00000, 0b00000, 0b00000, 0b01110, 0b00000, 0b00000, 0b00000],
        '_' => [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b11111],
        '/' => [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
        '&' => [0b01100, 0b10010, 0b10100, 0b01000, 0b10101, 0b10010, 0b01101],
        '!' => [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
        '?' => [0b01110, 0b10001, 0b00001, 0b00110, 0b00100, 0b00000, 0b00100],
        '*' => [0b00000, 0b10101, 0b01110, 0b11111, 0b01110, 0b10101, 0b00000],
        '@' => [0b01110, 0b10001, 0b10111, 0b10101, 0b10111, 0b10000, 0b01110],
        '#' => [0b01010, 0b11111, 0b01010, 0b01010, 0b11111, 0b01010, 0b00000],
        '\'' => [0b00100, 0b00100, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
        '(' => [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
        ')' => [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
        ' ' => [0, 0, 0, 0, 0, 0, 0],
        _ => return None,
    };
    Some(g)
}

/// Parses `#rrggbb` into an opaque color, defaulting to white.
fn parse_color(color_hex: Option<&str>) -> [u8; 3] {
    let Some(hex) = color_hex else {
        return [255, 255, 255];
    };
    let hex = hex.trim().trim_start_matches('#');
    if hex.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&hex[0..2], 16),
            u8::from_str_radix(&hex[2..4], 16),
            u8::from_str_radix(&hex[4..6], 16),
        ) {
            return [r, g, b];
        }
    }
    [255, 255, 255]
}

fn decode_image(data_url: &str) -> Option<RgbaImage> {
    let b64 = match data_url.find("base64,") {
        Some(idx) => &data_url[idx + 7..],
        None => data_url,
    };
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64.trim()).ok()?;
    image::load_from_memory(&bytes).ok().map(|img| img.to_rgba8())
}

/// Renders the stamp (logo + text side by side, or just one of them) at
/// `height` pixels tall, with `alpha` already applied.
fn render_stamp(spec: &WatermarkSpec, height: u32) -> Option<RgbaImage> {
    let color = parse_color(spec.color_hex.as_deref());
    let alpha = ((spec.opacity.min(100) as f32 / 100.0) * 255.0).round() as u8;

    let tint = spec.color_hex.as_deref().filter(|h| !h.trim().is_empty());
    let logo = spec
        .data_url
        .as_deref()
        .filter(|d| !d.trim().is_empty())
        .and_then(decode_image)
        .map(|img| {
            let (w, h) = img.dimensions();
            let scale = height as f32 / h.max(1) as f32;
            let tw = ((w.max(1) as f32 * scale).round() as u32).max(1);
            let mut tinted =
                image::imageops::resize(&img, tw, height, image::imageops::FilterType::Lanczos3);
            for px in tinted.pixels_mut() {
                if px.0[3] == 0 {
                    continue;
                }
                if tint.is_some() {
                    // Solid-tint logos (typical for a single-colour mark).
                    px.0[0] = color[0];
                    px.0[1] = color[1];
                    px.0[2] = color[2];
                }
                px.0[3] = ((px.0[3] as u32 * alpha as u32) / 255) as u8;
            }
            tinted
        });

    let text = spec.text.trim();
    let text_glyphs: Vec<[u8; GLYPH_H]> = text.chars().filter_map(glyph).collect();
    // A 5x7 glyph grid scaled so the cap height fills the requested height.
    let glyph_scale = (height as f32 / GLYPH_H as f32).max(1.0);
    let gap = (height as f32 * 0.35).round() as u32;
    let one = (GLYPH_W as f32 * glyph_scale).round() as u32;
    let space = (glyph_scale.round() as u32).max(1);
    let text_w = if text_glyphs.is_empty() {
        0
    } else {
        text_glyphs.len() as u32 * one + (text_glyphs.len() as u32 - 1) * space
    };

    let logo_w = logo.as_ref().map(|l| l.width()).unwrap_or(0);
    let total_w = match (logo_w, text_w) {
        (0, 0) => return None,
        (0, t) => t,
        (l, 0) => l,
        (l, t) => l + gap + t,
    };

    let mut stamp: RgbaImage =
        RgbaImage::from_pixel(total_w.max(1), height.max(1), Rgba([0, 0, 0, 0]));
    if let Some(l) = logo {
        image::imageops::overlay(&mut stamp, &l, 0, 0);
    }
    if text_w > 0 {
        let mut cursor = logo_w + if logo_w > 0 { gap } else { 0 };
        for g in &text_glyphs {
            for (row, bits) in g.iter().enumerate() {
                for col in 0..GLYPH_W {
                    if bits & (1 << (GLYPH_W - 1 - col)) == 0 {
                        continue;
                    }
                    let x0 = cursor + (col as f32 * glyph_scale).round() as u32;
                    let y0 = (row as f32 * glyph_scale).round() as u32;
                    let x1 = cursor + ((col + 1) as f32 * glyph_scale).round() as u32;
                    let y1 = ((row + 1) as f32 * glyph_scale).round() as u32;
                    for y in y0..y1.min(height) {
                        let x_end = x1.min(total_w);
                        for x in x0..x_end {
                            stamp.put_pixel(x, y, Rgba([color[0], color[1], color[2], alpha]));
                        }
                    }
                }
            }
            cursor += one + space;
        }
    }
    Some(stamp)
}

/// Draws `stamp` onto `canvas` at `(x, y)` with plain alpha blending.
fn blit(canvas: &mut RgbaImage, stamp: &RgbaImage, x: i64, y: i64) {
    let (cw, ch) = canvas.dimensions();
    for (sx, sy, src) in stamp.enumerate_pixels() {
        if src.0[3] == 0 {
            continue;
        }
        let dx = x + sx as i64;
        let dy = y + sy as i64;
        if dx < 0 || dy < 0 || dx as u32 >= cw || dy as u32 >= ch {
            continue;
        }
        let dst = canvas.get_pixel_mut(dx as u32, dy as u32);
        let sa = src.0[3] as f32 / 255.0;
        let da = dst.0[3] as f32 / 255.0;
        let out_a = sa + da * (1.0 - sa);
        if out_a <= 0.0 {
            continue;
        }
        for c in 0..3 {
            let v = (src.0[c] as f32 * sa + dst.0[c] as f32 * da * (1.0 - sa)) / out_a;
            dst.0[c] = v.round().clamp(0.0, 255.0) as u8;
        }
        dst.0[3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
    }
}

/// Rotates `stamp` by `angle_deg` around its center, growing the canvas so
/// nothing is clipped. Used for the diagonal tiled pattern.
fn rotate(stamp: &RgbaImage, angle_deg: f32) -> RgbaImage {
    if angle_deg.abs() < 0.01 {
        return stamp.clone();
    }
    let (w, h) = stamp.dimensions();
    let rad = angle_deg.to_radians();
    let (sin, cos) = rad.sin_cos();
    let out_w = ((w as f32 * cos.abs()) + (h as f32 * sin.abs())).ceil().max(1.0) as u32;
    let out_h = ((w as f32 * sin.abs()) + (h as f32 * cos.abs())).ceil().max(1.0) as u32;
    let mut out: RgbaImage = RgbaImage::from_pixel(out_w, out_h, Rgba([0, 0, 0, 0]));
    let (cx_in, cy_in) = (w as f32 / 2.0, h as f32 / 2.0);
    let (cx_out, cy_out) = (out_w as f32 / 2.0, out_h as f32 / 2.0);
    for (ox, oy, px) in out.enumerate_pixels_mut() {
        // Inverse-map the destination pixel back into the source stamp.
        let dx = ox as f32 + 0.5 - cx_out;
        let dy = oy as f32 + 0.5 - cy_out;
        let sx = (dx * cos + dy * sin + cx_in).floor();
        let sy = (-dx * sin + dy * cos + cy_in).floor();
        if sx < 0.0 || sy < 0.0 {
            continue;
        }
        let (sx, sy) = (sx as u32, sy as u32);
        if sx >= w || sy >= h {
            continue;
        }
        *px = *stamp.get_pixel(sx, sy);
    }
    out
}

/// Stamps `spec` onto `canvas`, either once (`position`) or tiled.
pub fn apply_watermark(canvas: &mut RgbaImage, spec: &WatermarkSpec) {
    if spec.is_empty() {
        return;
    }
    let (cw, ch) = canvas.dimensions();
    if cw == 0 || ch == 0 {
        return;
    }
    let mut height = ((ch as f32 * spec.size_pct.clamp(1.0, 40.0) / 100.0).round() as u32).max(6);
    let mut stamp = match render_stamp(spec, height) {
        Some(stamp) => stamp,
        None => return,
    };
    // Long text on a narrow canvas: shrink the whole stamp until it fits
    // with its margins instead of running off the edge.
    let margin_px = (cw.min(ch) as f32 * spec.margin_pct.clamp(0.0, 25.0) / 100.0).round() as u32;
    let available = cw.saturating_sub(margin_px * 2).max(8);
    if stamp.width() > available && !spec.tile {
        let scale = available as f32 / stamp.width() as f32;
        height = ((height as f32 * scale).round() as u32).max(6);
        stamp = match render_stamp(spec, height) {
            Some(stamp) => stamp,
            None => return,
        };
    }

    if spec.tile {
        let rotated = rotate(&stamp, spec.tile_angle_deg.clamp(-45.0, 45.0));
        let step_x = (rotated.width() as f32 * 1.9).max(1.0) as u32;
        let step_y = (rotated.height() as f32 * 2.6).max(1.0) as u32;
        let mut y = -(rotated.height() as i64) / 2;
        while y < ch as i64 {
            let mut x = -(rotated.width() as i64) / 2;
            while x < cw as i64 {
                blit(canvas, &rotated, x, y);
                x += step_x as i64;
            }
            y += step_y as i64;
        }
        return;
    }

    let margin = (cw.min(ch) as f32 * spec.margin_pct.clamp(0.0, 25.0) / 100.0).round() as i64;
    let (sw, sh) = (stamp.width() as i64, stamp.height() as i64);
    let (x, y) = match spec.position.as_str() {
        "bottom-left" => (margin, ch as i64 - sh - margin),
        "top-right" => (cw as i64 - sw - margin, margin),
        "top-left" => (margin, margin),
        "center" => ((cw as i64 - sw) / 2, (ch as i64 - sh) / 2),
        _ => (cw as i64 - sw - margin, ch as i64 - sh - margin),
    };
    blit(canvas, &stamp, x, y);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn canvas() -> RgbaImage {
        RgbaImage::from_pixel(200, 100, Rgba([0, 0, 0, 255]))
    }

    #[test]
    fn empty_spec_leaves_the_canvas_untouched() {
        let mut c = canvas();
        let before = c.clone();
        apply_watermark(&mut c, &WatermarkSpec::default());
        assert_eq!(c, before);
    }

    #[test]
    fn text_stamp_lands_in_the_bottom_right_corner() {
        let mut c = canvas();
        let spec = WatermarkSpec { text: "SALE".into(), ..Default::default() };
        apply_watermark(&mut c, &spec);
        let changed = (100..200)
            .flat_map(|x| (50..100).map(move |y| (x, y)))
            .any(|(x, y)| c.get_pixel(x, y).0[0] > 0);
        assert!(changed, "watermark should be visible in the bottom-right corner");
    }

    #[test]
    fn tiling_covers_the_whole_canvas() {
        let mut c = canvas();
        let spec = WatermarkSpec {
            text: "X".into(),
            tile: true,
            size_pct: 10.0,
            ..Default::default()
        };
        apply_watermark(&mut c, &spec);
        let painted = c.pixels().filter(|p| p.0[0] > 0).count();
        assert!(painted > 200, "diagonal tiling should paint many pixels, got {painted}");
    }

    #[test]
    fn rejects_bad_specs() {
        let spec = WatermarkSpec { size_pct: 500.0, ..Default::default() };
        assert!(spec.validate().is_err());
        let spec = WatermarkSpec { position: "nowhere".into(), ..Default::default() };
        assert!(spec.validate().is_err());
    }
}
