//! On-device watermarks for a finished canvas: a text stamp (with an optional
//! logo image next to it) or a single logo image, optionally tiled across the
//! whole picture. Pure pixel work on an RGBA canvas, exactly like the rest of
//! the compositing in [`crate::background`] - no network access, the glyphs
//! come from a small font bundled into the binary (Latin + Cyrillic + the
//! punctuation a product stamp needs), so the app stays offline-only.

use ab_glyph::{Font, FontRef, PxScale, ScaleFont};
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

/// The bundled watermark font: DejaVu Sans Bold, subset to Latin + Cyrillic
/// (+ currency and punctuation) so it is ~58 KB instead of ~700 KB. Compiled
/// into the binary, so no font file has to ship alongside the app and nothing
/// is ever downloaded.
const WATERMARK_FONT: &[u8] = include_bytes!("../assets/watermark-font.ttf");

/// Height of a stamp line as a fraction of the requested `height`; the
/// remaining space is the ascender/descender padding a font needs.
const TEXT_LINE_RATIO: f32 = 1.34;

/// Renders `text` with the bundled font into a transparent raster `height`
/// pixels tall. Returns the raster and its ink width, or `None` when the text
/// is blank.
fn render_text(text: &str, height: u32, color: [u8; 3], alpha: u8) -> Option<(RgbaImage, u32)> {
    let text = text.trim_end();
    if text.trim().is_empty() {
        return None;
    }
    let font = FontRef::try_from_slice(WATERMARK_FONT).ok()?;
    let px = (height as f32 / TEXT_LINE_RATIO).max(4.0);
    let scaled = font.as_scaled(PxScale::from(px));
    let ascent = scaled.ascent();
    let descent = scaled.descent();

    // Width first, so the raster can be allocated exactly once.
    let mut width = 0.0f32;
    let mut prev = None;
    for ch in text.chars() {
        let id = scaled.glyph_id(ch);
        if let Some(p) = prev {
            width += scaled.kern(p, id);
        }
        width += scaled.h_advance(id);
        prev = Some(id);
    }
    let w = width.ceil().max(1.0) as u32;
    let mut img: RgbaImage = RgbaImage::from_pixel(w, height.max(1), Rgba([0, 0, 0, 0]));

    let baseline = ascent + (height as f32 - (ascent - descent)) / 2.0;
    let mut caret = 0.0f32;
    let mut prev = None;
    for ch in text.chars() {
        let id = scaled.glyph_id(ch);
        if let Some(p) = prev {
            caret += scaled.kern(p, id);
        }
        if let Some(glyph) = font.outline_glyph(id.with_scale_and_position(
            PxScale::from(px),
            ab_glyph::point(caret, baseline),
        )) {
            let bounds = glyph.px_bounds();
            glyph.draw(|gx, gy, coverage| {
                if coverage <= 0.0 {
                    return;
                }
                let x = bounds.min.x as i64 + gx as i64;
                let y = bounds.min.y as i64 + gy as i64;
                if x < 0 || y < 0 || x as u32 >= w || y as u32 >= height {
                    return;
                }
                // Straight alpha over the transparent raster: the glyph's
                // own coverage times the requested opacity.
                let a = (coverage * alpha as f32).round().clamp(0.0, 255.0) as u8;
                if a == 0 {
                    return;
                }
                img.put_pixel(x as u32, y as u32, Rgba([color[0], color[1], color[2], a]));
            });
        }
        caret += scaled.h_advance(id);
        prev = Some(id);
    }
    Some((img, w))
}

/// Average luminance (0-255) under the `stamp` rectangle placed at `(x, y)`,
/// used to pick a readable colour for an "auto" watermark.
fn luminance_under(canvas: &RgbaImage, stamp: &RgbaImage, x: i64, y: i64) -> f32 {
    let (cw, ch) = canvas.dimensions();
    let mut sum = 0.0f32;
    let mut n = 0.0f32;
    let step_x = (stamp.width() / 64).max(1) as i64;
    let step_y = (stamp.height() / 64).max(1) as i64;
    let mut sy = 0i64;
    while sy < stamp.height() as i64 {
        let mut sx = 0i64;
        while sx < stamp.width() as i64 {
            let px = x + sx;
            let py = y + sy;
            if px >= 0 && py >= 0 && (px as u32) < cw && (py as u32) < ch {
                let p = canvas.get_pixel(px as u32, py as u32);
                // Unpainted (transparent) canvas areas count as light, since
                // a transparent PNG opens on a white page in most viewers.
                let a = p.0[3] as f32 / 255.0;
                let lum = 0.299 * p.0[0] as f32 + 0.587 * p.0[1] as f32 + 0.114 * p.0[2] as f32;
                sum += lum * a + 255.0 * (1.0 - a);
                n += 1.0;
            }
            sx += step_x;
        }
        sy += step_y;
    }
    if n == 0.0 {
        128.0
    } else {
        sum / n
    }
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
fn render_stamp(spec: &WatermarkSpec, height: u32, auto_dark: bool) -> Option<RgbaImage> {
    let color = if auto_dark {
        [0, 0, 0]
    } else {
        parse_color(spec.color_hex.as_deref())
    };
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
    let (text_img, text_w) = match render_text(text, height, color, alpha) {
        Some((img, w)) => (Some(img), w),
        None => (None, 0),
    };

    let logo_w = logo.as_ref().map(|l| l.width()).unwrap_or(0);
    let gap = (height as f32 * 0.35).round() as u32;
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
    if let Some(t) = text_img {
        let x = logo_w + if logo_w > 0 { gap } else { 0 };
        image::imageops::overlay(&mut stamp, &t, x as i64, 0);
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
    let mut stamp = match render_stamp(spec, height, false) {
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
        stamp = match render_stamp(spec, height, false) {
            Some(stamp) => stamp,
            None => return,
        };
    }

    let margin = (cw.min(ch) as f32 * spec.margin_pct.clamp(0.0, 25.0) / 100.0).round() as i64;
    let (sw, sh) = (stamp.width() as i64, stamp.height() as i64);
    let place = |sw: i64, sh: i64| -> (i64, i64) {
        match spec.position.as_str() {
            "bottom-left" => (margin, ch as i64 - sh - margin),
            "top-right" => (cw as i64 - sw - margin, margin),
            "top-left" => (margin, margin),
            "center" => ((cw as i64 - sw) / 2, (ch as i64 - sh) / 2),
            _ => (cw as i64 - sw - margin, ch as i64 - sh - margin),
        }
    };

    // A white stamp disappears on a white (or transparent-to-white) backdrop.
    // When the caller left the colour on "auto", pick black instead whenever
    // the picture underneath is light - the same thing a designer would do.
    if spec.color_hex.is_none() && !spec.text.trim().is_empty() {
        let (x, y) = place(sw, sh);
        if luminance_under(canvas, &stamp, x, y) > 155.0 {
            if let Some(dark) = render_stamp(spec, height, true) {
                stamp = dark;
            }
        }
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

    let (x, y) = place(sw, sh);
    blit(canvas, &stamp, x, y);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn canvas() -> RgbaImage {
        RgbaImage::from_pixel(200, 100, Rgba([0, 0, 0, 255]))
    }

    /// Pixels that differ from the (black) canvas by more than a hair.
    fn painted(img: &RgbaImage) -> usize {
        img.pixels()
            .filter(|p| p.0[0] > 10 || p.0[1] > 10 || p.0[2] > 10)
            .count()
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

    /// Regression: the old bitmap font only knew Latin, so a Cyrillic text
    /// silently drew nothing at all (the app "worked" once and then a
    /// Russian watermark looked broken).
    #[test]
    fn cyrillic_text_is_rendered() {
        for text in ["МОЙ МАГАЗИН", "мой магазин", "© Мой магазин"] {
            let mut c = canvas();
            let spec = WatermarkSpec {
                text: text.into(),
                opacity: 100,
                size_pct: 12.0,
                ..Default::default()
            };
            apply_watermark(&mut c, &spec);
            assert!(painted(&c) > 100, "{text:?} should paint glyph pixels");
        }
    }

    #[test]
    fn latin_and_cyrillic_render_at_comparable_widths() {
        let font = FontRef::try_from_slice(WATERMARK_FONT).unwrap();
        let scaled = font.as_scaled(PxScale::from(24.0));
        let width = |text: &str| -> f32 {
            text.chars().map(|c| scaled.h_advance(scaled.glyph_id(c))).sum()
        };
        assert!(width("МОЙ МАГАЗИН") > 40.0);
        assert!(width("MY SHOP") > 40.0);
    }

    /// A white stamp on a light picture is invisible - "auto" colour has to
    /// flip it to black instead.
    #[test]
    fn auto_colour_turns_dark_on_a_light_background() {
        let mut c = RgbaImage::from_pixel(200, 100, Rgba([255, 255, 255, 255]));
        let spec = WatermarkSpec { text: "SHOP".into(), opacity: 100, size_pct: 12.0, ..Default::default() };
        apply_watermark(&mut c, &spec);
        let dark = c.pixels().filter(|p| p.0[0] < 100).count();
        assert!(dark > 40, "stamp should be dark on a white canvas, got {dark} px");
    }

    /// ...while an explicitly chosen colour is respected as-is.
    #[test]
    fn explicit_colour_is_not_overridden() {
        let mut c = RgbaImage::from_pixel(200, 100, Rgba([255, 255, 255, 255]));
        let spec = WatermarkSpec {
            text: "SHOP".into(),
            opacity: 100,
            size_pct: 12.0,
            color_hex: Some("#ff0000".into()),
            ..Default::default()
        };
        apply_watermark(&mut c, &spec);
        let red = c.pixels().filter(|p| p.0[0] > 200 && p.0[1] < 80 && p.0[2] < 80).count();
        assert!(red > 40, "the chosen red should be used, got {red} px");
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
        let count = painted(&c);
        assert!(count > 200, "diagonal tiling should paint many pixels, got {count}");
    }

    #[test]
    fn long_text_is_shrunk_to_fit() {
        let mut c = RgbaImage::from_pixel(200, 200, Rgba([0, 0, 0, 255]));
        let spec = WatermarkSpec {
            text: "ОЧЕНЬ ДЛИННАЯ НАДПИСЬ МАГАЗИНА 2026".into(),
            opacity: 100,
            size_pct: 30.0,
            ..Default::default()
        };
        apply_watermark(&mut c, &spec);
        assert!(painted(&c) > 100);
    }

    #[test]
    fn rejects_bad_specs() {
        let spec = WatermarkSpec { size_pct: 500.0, ..Default::default() };
        assert!(spec.validate().is_err());
        let spec = WatermarkSpec { position: "nowhere".into(), ..Default::default() };
        assert!(spec.validate().is_err());
    }
}
