//! On-device background fill (solid color or linear gradient) + drop shadow
//! compositing for the single-image "edit background" panel and batch runs. Everything here operates on an
//! already background-removed RGBA image; no AI or network involved,
//! consistent with the rest of the app.

use base64::Engine;
use image::imageops::{self, FilterType};
use image::{ImageBuffer, Luma, Rgba, RgbaImage};
use serde::Deserialize;

/// A transparent overlay image composited on top of the canvas (picture-in-picture).
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlaySpec {
    /// Data URL (`data:image/png;base64,...`) or raw base64 of the overlay image.
    pub data_url: String,
    /// Horizontal center position as % of canvas width (0..100).
    pub x_pct: f32,
    /// Vertical center position as % of canvas height (0..100).
    pub y_pct: f32,
    /// Overlay height as % of canvas height (5..150).
    pub scale_pct: f32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShadowSpec {
    /// One of "floor3d", "natural", "overhead", "left", "right", "custom".
    pub preset: String,
    /// 0-100.
    pub opacity: u8,
    /// Only used when `preset == "custom"`: direction in degrees, 0 =
    /// straight down, increasing clockwise.
    pub angle_deg: Option<f32>,
    /// Only used when `preset == "custom"`: offset distance, as a
    /// percentage of the image's longer side.
    pub distance_pct: Option<f32>,
    /// 2D horizontal offset in percent of image width (-50..50).
    #[serde(default)]
    pub offset_x_pct: Option<f32>,
    /// 2D vertical offset in percent of image height (-50..50).
    #[serde(default)]
    pub offset_y_pct: Option<f32>,
    /// Blur / softness (0..100).
    #[serde(default)]
    pub blur_pct: Option<f32>,
    /// 3D horizontal skew / direction (-100..100, negative = left, positive = right).
    #[serde(default)]
    pub skew_3d: Option<f32>,
    /// 3D floor perspective length / squash (5..100).
    #[serde(default)]
    pub perspective_3d: Option<f32>,
    /// 3D depth tilt (-100..100, positive = behind model, negative = in front).
    #[serde(default)]
    pub tilt_3d: Option<f32>,
    /// Ground contact shadow intensity under the feet (0..100).
    #[serde(default)]
    pub contact_3d: Option<f32>,
}

/// A two-stop linear gradient, with the same angle convention as CSS
/// `linear-gradient(<angle>deg, from, to)` so the frontend can draw its
/// swatches with plain CSS and get an identical result: 0 = bottom to top,
/// 90 = left to right, 180 = top to bottom.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GradientSpec {
    pub from: String,
    pub to: String,
    pub angle_deg: f32,
}

/// What goes behind the subject.
#[derive(Clone, Debug, PartialEq)]
pub enum Fill {
    Transparent,
    Solid(Rgba<u8>),
    Linear { from: Rgba<u8>, to: Rgba<u8>, angle_deg: f32 },
}

impl Fill {
    /// Resolves the frontend's background options. A gradient takes
    /// precedence over a solid color; neither means transparent.
    pub fn resolve(background_hex: Option<&str>, gradient: Option<&GradientSpec>) -> Result<Fill, String> {
        if let Some(g) = gradient {
            if !g.angle_deg.is_finite() {
                return Err("invalid gradient angle".to_string());
            }
            return Ok(Fill::Linear {
                from: parse_hex_color(&g.from)?,
                to: parse_hex_color(&g.to)?,
                angle_deg: g.angle_deg,
            });
        }
        Ok(match background_hex {
            Some(hex) => Fill::Solid(parse_hex_color(hex)?),
            None => Fill::Transparent,
        })
    }

    pub fn is_transparent(&self) -> bool {
        matches!(self, Fill::Transparent)
    }

    /// A `w` x `h` canvas painted with this fill.
    fn render(&self, w: u32, h: u32) -> RgbaImage {
        match *self {
            Fill::Transparent => ImageBuffer::from_pixel(w, h, Rgba([0, 0, 0, 0])),
            Fill::Solid(color) => ImageBuffer::from_pixel(w, h, color),
            Fill::Linear { from, to, angle_deg } => {
                // CSS gradient line: through the center, along (sin a, -cos a),
                // long enough that the corners land exactly on 0% and 100%.
                let angle = angle_deg.to_radians();
                let (dx, dy) = (angle.sin(), -angle.cos());
                let (wf, hf) = (w as f32, h as f32);
                let length = (wf * dx.abs() + hf * dy.abs()).max(1.0);
                let (cx, cy) = (wf / 2.0, hf / 2.0);
                ImageBuffer::from_fn(w, h, |x, y| {
                    let (px, py) = (x as f32 + 0.5 - cx, y as f32 + 0.5 - cy);
                    let t = ((px * dx + py * dy) / length + 0.5).clamp(0.0, 1.0);
                    let lerp = |a: u8, b: u8| (a as f32 + (b as f32 - a as f32) * t).round() as u8;
                    Rgba([lerp(from.0[0], to.0[0]), lerp(from.0[1], to.0[1]), lerp(from.0[2], to.0[2]), 255])
                })
            }
        }
    }
}

/// Parses a `#rrggbb` (or bare `rrggbb`) hex string into an opaque color.
pub fn parse_hex_color(hex: &str) -> Result<Rgba<u8>, String> {
    let hex = hex.trim_start_matches('#');
    if hex.len() != 6 {
        return Err(format!("invalid color \"{hex}\" (expected #rrggbb)"));
    }
    let byte = |i: usize| -> Result<u8, String> {
        u8::from_str_radix(&hex[i..i + 2], 16).map_err(|_| format!("invalid color \"{hex}\""))
    };
    Ok(Rgba([byte(0)?, byte(2)?, byte(4)?, 255]))
}

/// Standard "source over destination" alpha compositing, in straight
/// (non-premultiplied) alpha.
fn over(dst: Rgba<u8>, src: Rgba<u8>) -> Rgba<u8> {
    let sa = src.0[3] as f32 / 255.0;
    if sa <= 0.0 {
        return dst;
    }
    let da = dst.0[3] as f32 / 255.0;
    let out_a = sa + da * (1.0 - sa);
    let mix = |s: u8, d: u8| -> u8 {
        let s = s as f32 / 255.0;
        let d = d as f32 / 255.0;
        (((s * sa + d * da * (1.0 - sa)) / out_a) * 255.0)
            .round()
            .clamp(0.0, 255.0) as u8
    };
    Rgba([
        mix(src.0[0], dst.0[0]),
        mix(src.0[1], dst.0[1]),
        mix(src.0[2], dst.0[2]),
        (out_a * 255.0).round().clamp(0.0, 255.0) as u8,
    ])
}

/// Offset (dx, dy) in pixels and blur sigma for a 2D drop shadow, sized
/// relative to the image so the look stays consistent across resolutions.
fn shadow_params(spec: &ShadowSpec, w: u32, h: u32) -> (f32, f32, f32) {
    let (w, h) = (w as f32, h as f32);
    let long_side = w.max(h);
    let (base_dx, base_dy, base_sigma) = match spec.preset.as_str() {
        "overhead" => (0.0, 0.03 * h, 0.05 * long_side),
        "left" => (-0.12 * w, 0.05 * h, 0.025 * long_side),
        "right" => (0.12 * w, 0.05 * h, 0.025 * long_side),
        "custom" => {
            let angle = spec.angle_deg.unwrap_or(0.0).to_radians();
            let distance = spec.distance_pct.unwrap_or(8.0).clamp(0.0, 100.0) / 100.0 * long_side;
            (distance * angle.sin(), distance * angle.cos(), 0.03 * long_side)
        }
        // "natural" and anything unrecognized.
        _ => (0.0, 0.06 * h, 0.02 * long_side),
    };
    let dx = base_dx + spec.offset_x_pct.unwrap_or(0.0).clamp(-50.0, 50.0) / 100.0 * w;
    let dy = base_dy + spec.offset_y_pct.unwrap_or(0.0).clamp(-50.0, 50.0) / 100.0 * h;
    let sigma = match spec.blur_pct {
        Some(pct) => (pct.clamp(0.0, 100.0) / 100.0 * 0.08 * long_side).max(0.5),
        None => base_sigma,
    };
    (dx, dy, sigma)
}

/// Renders a studio-style 3D floor/ground shadow anchored at the bottom of the
/// subject (feet/base), with perspective squash, horizontal skew, depth tilt,
/// distance falloff, and a grounded contact shadow.
fn render_floor_3d_shadow(
    image: &RgbaImage,
    spec: &ShadowSpec,
) -> ImageBuffer<Luma<u8>, Vec<u8>> {
    let (w, h) = image.dimensions();
    let mut cast_mask: ImageBuffer<Luma<u8>, Vec<u8>> = ImageBuffer::new(w, h);
    let mut contact_mask: ImageBuffer<Luma<u8>, Vec<u8>> = ImageBuffer::new(w, h);

    // Find vertical bounds of the visible subject so the shadow anchors at the feet.
    let mut y_top = h;
    let mut y_bottom = 0u32;
    for (_, y, pixel) in image.enumerate_pixels() {
        if pixel.0[3] > 8 {
            y_top = y_top.min(y);
            y_bottom = y_bottom.max(y);
        }
    }
    if y_top >= h || y_bottom < y_top {
        return cast_mask;
    }

    let subject_h = (y_bottom - y_top).max(1) as f32;
    let (wf, hf) = (w as f32, h as f32);
    let long_side = wf.max(hf);

    // 2D fine-tuning offsets
    let dx_2d = spec.offset_x_pct.unwrap_or(0.0).clamp(-50.0, 50.0) / 100.0 * wf;
    let dy_2d = spec.offset_y_pct.unwrap_or(0.0).clamp(-50.0, 50.0) / 100.0 * hf;

    // 3D floor projection parameters (defaults match studio fashion shadow: soft cast to back-left)
    let skew = spec.skew_3d.unwrap_or(-45.0).clamp(-100.0, 100.0) / 100.0 * 1.4;
    let persp = spec.perspective_3d.unwrap_or(22.0).clamp(5.0, 100.0) / 100.0;
    let tilt = spec.tilt_3d.unwrap_or(30.0).clamp(-100.0, 100.0) / 100.0;
    let contact_strength = spec.contact_3d.unwrap_or(60.0).clamp(0.0, 100.0) / 100.0;

    for (x, y, pixel) in image.enumerate_pixels() {
        let alpha = pixel.0[3];
        if alpha == 0 {
            continue;
        }
        let h_above = (y_bottom as f32 - y as f32).max(0.0);
        let t = (h_above / subject_h).clamp(0.0, 1.0);

        // Project onto the floor plane anchored at y_bottom.
        let sx = (x as f32 + h_above * skew + dx_2d).round() as i32;
        let sy = (y_bottom as f32 - h_above * persp * tilt + dy_2d).round() as i32;

        // Smooth studio falloff: darkest near the feet, fading as it stretches away.
        let falloff = (1.0 - t * 0.82).max(0.0).powf(1.4);
        let cast_val = (alpha as f32 * falloff).round().clamp(0.0, 255.0) as u8;

        if sx >= 0 && sy >= 0 && (sx as u32) < w && (sy as u32) < h {
            let p = cast_mask.get_pixel_mut(sx as u32, sy as u32);
            if cast_val > p.0[0] {
                p.0[0] = cast_val;
            }
        }

        // Contact shadow right under the feet/base (bottom 4% of subject height).
        if contact_strength > 0.0 && t <= 0.04 {
            let cx = (x as f32 + dx_2d).round() as i32;
            let cy = (y_bottom as f32 + dy_2d + 0.004 * hf).round() as i32;
            let c_falloff = 1.0 - (t / 0.04);
            let c_val = (alpha as f32 * c_falloff * contact_strength)
                .round()
                .clamp(0.0, 255.0) as u8;
            if cx >= 0 && cy >= 0 && (cx as u32) < w && (cy as u32) < h {
                let p = contact_mask.get_pixel_mut(cx as u32, cy as u32);
                if c_val > p.0[0] {
                    p.0[0] = c_val;
                }
            }
        }
    }

    let blur_pct = spec.blur_pct.unwrap_or(45.0).clamp(0.0, 100.0);
    let sigma_cast = (blur_pct / 100.0 * 0.055 * long_side).max(1.0);
    let blurred_cast = image::imageops::blur(&cast_mask, sigma_cast);

    if contact_strength <= 0.0 {
        return blurred_cast;
    }

    let sigma_contact = (0.008 * long_side).max(1.0);
    let blurred_contact = image::imageops::blur(&contact_mask, sigma_contact);

    let mut combined = blurred_cast;
    for (x, y, p) in combined.enumerate_pixels_mut() {
        let c = blurred_contact.get_pixel(x, y).0[0] as u16;
        let v = (p.0[0] as u16 + c).min(255) as u8;
        p.0[0] = v;
    }
    combined
}

/// Adjusts brightness of visible pixels (`brightness` in -100..=100; 0 = unchanged).
pub fn apply_brightness(image: &RgbaImage, brightness: f32) -> RgbaImage {
    let b = brightness.clamp(-100.0, 100.0);
    if b.abs() < 0.01 {
        return image.clone();
    }
    let delta = b * 1.28;
    ImageBuffer::from_fn(image.width(), image.height(), |x, y| {
        let p = *image.get_pixel(x, y);
        if p.0[3] == 0 {
            return p;
        }
        let adj = |c: u8| (c as f32 + delta).round().clamp(0.0, 255.0) as u8;
        Rgba([adj(p.0[0]), adj(p.0[1]), adj(p.0[2]), p.0[3]])
    })
}

/// Composites one or more transparent overlay images (picture-in-picture)
/// onto `canvas` in order.
pub fn apply_overlays(canvas: &mut RgbaImage, overlays: &[OverlaySpec]) {
    let (cw, ch) = canvas.dimensions();
    if cw == 0 || ch == 0 {
        return;
    }
    for ov in overlays {
        let b64 = match ov.data_url.find("base64,") {
            Some(idx) => &ov.data_url[idx + 7..],
            None => ov.data_url.as_str(),
        };
        let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64.trim()) else {
            continue;
        };
        let Ok(dyn_img) = image::load_from_memory(&bytes) else {
            continue;
        };
        let rgba = dyn_img.to_rgba8();
        let (ow, oh) = rgba.dimensions();
        if ow == 0 || oh == 0 {
            continue;
        }
        let scale = ov.scale_pct.clamp(5.0, 150.0) / 100.0;
        let target_h = ((ch as f32 * scale).round() as u32).max(1);
        let target_w = (((ow as f32 / oh as f32) * target_h as f32).round() as u32).max(1);
        let resized = imageops::resize(&rgba, target_w, target_h, FilterType::Lanczos3);

        let cx = (ov.x_pct.clamp(0.0, 100.0) / 100.0 * cw as f32).round() as i32;
        let cy = (ov.y_pct.clamp(0.0, 100.0) / 100.0 * ch as f32).round() as i32;
        let x0 = cx - (target_w as i32) / 2;
        let y0 = cy - (target_h as i32) / 2;

        for (lx, ly, src) in resized.enumerate_pixels() {
            if src.0[3] == 0 {
                continue;
            }
            let dx = x0 + lx as i32;
            let dy = y0 + ly as i32;
            if dx >= 0 && dy >= 0 && (dx as u32) < cw && (dy as u32) < ch {
                let dst = canvas.get_pixel_mut(dx as u32, dy as u32);
                *dst = over(*dst, *src);
            }
        }
    }
}

/// Composites `image` (an already background-removed RGBA cutout) onto
/// `fill`, with an optional drop shadow rendered from the cutout's own
/// alpha channel — entirely on-device, no AI involved.
pub fn composite(image: &RgbaImage, fill: &Fill, shadow: Option<&ShadowSpec>) -> RgbaImage {
    let (w, h) = image.dimensions();
    let mut out = fill.render(w, h);

    if let Some(spec) = shadow {
        let blurred = if spec.preset == "floor3d" {
            render_floor_3d_shadow(image, spec)
        } else {
            let (dx, dy, sigma) = shadow_params(spec, w, h);
            let (dx, dy) = (dx.round() as i32, dy.round() as i32);

            // The shadow's raw shape, before blurring: the subject's own alpha
            // channel, shifted by the preset's offset.
            let mut mask: ImageBuffer<Luma<u8>, Vec<u8>> = ImageBuffer::new(w, h);
            for (x, y, pixel) in image.enumerate_pixels() {
                let alpha = pixel.0[3];
                if alpha == 0 {
                    continue;
                }
                let (tx, ty) = (x as i32 + dx, y as i32 + dy);
                if tx >= 0 && ty >= 0 && (tx as u32) < w && (ty as u32) < h {
                    mask.put_pixel(tx as u32, ty as u32, Luma([alpha]));
                }
            }
            image::imageops::blur(&mask, sigma.max(0.5))
        };

        let opacity = spec.opacity.min(100) as f32 / 100.0;

        for (x, y, pixel) in out.enumerate_pixels_mut() {
            let strength = blurred.get_pixel(x, y).0[0] as f32 * opacity;
            if strength <= 0.0 {
                continue;
            }
            *pixel = over(*pixel, Rgba([0, 0, 0, strength.round().clamp(0.0, 255.0) as u8]));
        }
    }

    for (x, y, pixel) in out.enumerate_pixels_mut() {
        *pixel = over(*pixel, *image.get_pixel(x, y));
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A 10x10 fully-opaque red square on an otherwise transparent canvas.
    fn cutout() -> RgbaImage {
        ImageBuffer::from_fn(10, 10, |x, y| {
            if (2..8).contains(&x) && (2..8).contains(&y) {
                Rgba([220, 40, 40, 255])
            } else {
                Rgba([0, 0, 0, 0])
            }
        })
    }

    #[test]
    fn no_background_no_shadow_is_unchanged() {
        let image = cutout();
        let out = composite(&image, &Fill::Transparent, None);
        assert_eq!(out, image);
    }

    #[test]
    fn solid_background_fills_transparent_pixels_and_keeps_subject() {
        let image = cutout();
        let fill = Fill::resolve(Some("#ffffff"), None).unwrap();
        let out = composite(&image, &fill, None);
        assert_eq!(out.get_pixel(0, 0), &Rgba([255, 255, 255, 255]));
        assert_eq!(out.get_pixel(4, 4), &Rgba([220, 40, 40, 255]));
    }

    #[test]
    fn rejects_malformed_hex_colors() {
        assert!(Fill::resolve(Some("not-a-color"), None).is_err());
        let gradient = GradientSpec { from: "#fff".to_string(), to: "#000000".to_string(), angle_deg: 90.0 };
        assert!(Fill::resolve(None, Some(&gradient)).is_err());
    }

    #[test]
    fn gradient_takes_precedence_and_runs_in_the_css_direction() {
        let gradient = GradientSpec { from: "#000000".to_string(), to: "#ffffff".to_string(), angle_deg: 90.0 };
        let fill = Fill::resolve(Some("#ff0000"), Some(&gradient)).unwrap();
        assert!(matches!(fill, Fill::Linear { .. }));

        // 90deg = left to right: dark on the left edge, light on the right,
        // and the same down each column.
        let out = composite(&ImageBuffer::new(100, 10), &fill, None);
        assert!(out.get_pixel(0, 5).0[0] < 5);
        assert!(out.get_pixel(99, 5).0[0] > 250);
        assert_eq!(out.get_pixel(50, 0), out.get_pixel(50, 9));

        // 180deg = top to bottom.
        let down = Fill::Linear { from: Rgba([0, 0, 0, 255]), to: Rgba([255, 255, 255, 255]), angle_deg: 180.0 };
        let out = composite(&ImageBuffer::new(10, 100), &down, None);
        assert!(out.get_pixel(5, 0).0[0] < out.get_pixel(5, 99).0[0]);
    }

    #[test]
    fn shadow_darkens_pixels_below_the_subject_without_touching_the_subject_itself() {
        let image = cutout();
        let shadow = ShadowSpec {
            preset: "natural".to_string(),
            opacity: 100,
            angle_deg: None,
            distance_pct: None,
            offset_x_pct: None,
            offset_y_pct: None,
            blur_pct: None,
            skew_3d: None,
            perspective_3d: None,
            tilt_3d: None,
            contact_3d: None,
        };
        let fill = Fill::resolve(Some("#ffffff"), None).unwrap();
        let out = composite(&image, &fill, Some(&shadow));

        // The subject itself is drawn last, untouched by the shadow layer beneath it.
        assert_eq!(out.get_pixel(4, 4), &Rgba([220, 40, 40, 255]));

        // A pixel below the subject, on the white background, should have
        // been darkened by the blurred shadow ("natural" offsets downward).
        let shadowed = out.get_pixel(4, 8);
        assert!(
            shadowed.0[0] < 255,
            "expected the shadow to darken pixels below the subject, got {shadowed:?}"
        );
    }

    #[test]
    fn floor3d_shadow_casts_to_the_side_and_keeps_subject_intact() {
        let image = cutout();
        let shadow = ShadowSpec {
            preset: "floor3d".to_string(),
            opacity: 80,
            angle_deg: None,
            distance_pct: None,
            offset_x_pct: Some(0.0),
            offset_y_pct: Some(0.0),
            blur_pct: Some(30.0),
            skew_3d: Some(-50.0),
            perspective_3d: Some(25.0),
            tilt_3d: Some(30.0),
            contact_3d: Some(60.0),
        };
        let fill = Fill::resolve(Some("#ffffff"), None).unwrap();
        let out = composite(&image, &fill, Some(&shadow));

        assert_eq!(out.get_pixel(4, 4), &Rgba([220, 40, 40, 255]));
        let shadowed = out.get_pixel(1, 7);
        assert!(
            shadowed.0[0] < 255,
            "expected floor3d shadow to darken pixels to the left of the base, got {shadowed:?}"
        );
    }
}
