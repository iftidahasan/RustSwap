use image::{imageops::FilterType, GrayImage, Luma, Rgb, RgbImage};
use ndarray::Array4;
use ort::{session::Session, value::TensorRef};

use crate::{
    config::{ColorTransferMode, MaskType},
    error::AppError,
    pipeline::align::{sample_bilinear_rgb, Affine2D},
};

/// Optional BiSeNet 19-class face-parsing model for occlusion-aware masking
/// (preserves glasses, hair strands, hands, hats, and microphone occlusions cleanly).
pub struct FaceParser {
    session: Session,
    input_size: u32,
}

impl FaceParser {
    pub fn new(session: Session) -> Self {
        Self {
            session,
            input_size: 512,
        }
    }

    /// Returns a 0..255 soft mask keeping facial skin, brows, eyes, nose, and mouth regions.
    pub fn parse_face_mask(&mut self, aligned_512: &RgbImage) -> Result<GrayImage, AppError> {
        let sz = self.input_size;
        let resized = if aligned_512.width() == sz && aligned_512.height() == sz {
            aligned_512.clone()
        } else {
            image::imageops::resize(aligned_512, sz, sz, FilterType::Triangle)
        };

        // ImageNet normalization used by BiSeNet CelebAMask-HQ
        let mean = [0.485f32, 0.456, 0.406];
        let std = [0.229f32, 0.224, 0.225];
        let mut tensor = Array4::<f32>::zeros((1, 3, sz as usize, sz as usize));
        for y in 0..sz {
            for x in 0..sz {
                let p = resized.get_pixel(x, y);
                tensor[[0, 0, y as usize, x as usize]] = (p[0] as f32 / 255.0 - mean[0]) / std[0];
                tensor[[0, 1, y as usize, x as usize]] = (p[1] as f32 / 255.0 - mean[1]) / std[1];
                tensor[[0, 2, y as usize, x as usize]] = (p[2] as f32 / 255.0 - mean[2]) / std[2];
            }
        }

        let input_ref = TensorRef::from_array_view(&tensor)
            .map_err(|e| AppError::Inference(format!("BiSeNet tensor error: {e}")))?;
        let outputs = self
            .session
            .run(ort::inputs![input_ref])
            .map_err(|e| AppError::Inference(format!("BiSeNet inference failed: {e}")))?;

        let logits = outputs[0]
            .try_extract_array::<f32>()
            .map_err(|e| AppError::Inference(format!("BiSeNet output extract error: {e}")))?;

        // CelebAMask-HQ classes to INCLUDE in the swapped face mask:
        // 1=skin, 2=l_brow, 3=r_brow, 4=l_eye, 5=r_eye, 10=nose, 11=mouth, 12=u_lip, 13=l_lip
        // Excluded: 6=eyeglasses, 14=neck, 16=clothes, 17=hair, 18=hat (preserves real occlusions!)
        const KEEP_CLASSES: [usize; 9] = [1, 2, 3, 4, 5, 10, 11, 12, 13];
        let num_classes = logits.shape().get(1).copied().unwrap_or(19);

        let mut mask = GrayImage::new(sz, sz);
        for y in 0..sz {
            for x in 0..sz {
                let mut best_c = 0usize;
                let mut best_v = f32::NEG_INFINITY;
                for c in 0..num_classes {
                    let v = logits[[0, c, y as usize, x as usize]];
                    if v > best_v {
                        best_v = v;
                        best_c = c;
                    }
                }
                let val = if KEEP_CLASSES.contains(&best_c) { 255 } else { 0 };
                mask.put_pixel(x, y, Luma([val]));
            }
        }
        Ok(mask)
    }
}

/// Generates a smooth elliptical face mask when BiSeNet is disabled or unavailable.
pub fn elliptical_mask(size: u32) -> GrayImage {
    let mut mask = GrayImage::new(size, size);
    let cx = size as f32 * 0.5;
    let cy = size as f32 * 0.52;
    let rx = size as f32 * 0.36;
    let ry = size as f32 * 0.44;

    for y in 0..size {
        for x in 0..size {
            let dx = (x as f32 - cx) / rx;
            let dy = (y as f32 - cy) / ry;
            let d = (dx * dx + dy * dy).sqrt();
            let v = if d <= 0.72 {
                255.0
            } else if d >= 1.0 {
                0.0
            } else {
                let t = (1.0 - d) / 0.28;
                255.0 * t * t * (3.0 - 2.0 * t) // smoothstep feather
            };
            mask.put_pixel(x, y, Luma([v.round().clamp(0.0, 255.0) as u8]));
        }
    }
    mask
}

/// Fast separable erosion + Gaussian-approximate 2-pass box blur for seamless mask edges.
pub fn refine_mask(raw: &GrayImage, erode_px: u32, blur_px: u32) -> GrayImage {
    let (w, h) = raw.dimensions();
    let mut cur = raw.clone();

    if erode_px > 0 {
        let r = erode_px as i32;
        let mut eroded = GrayImage::new(w, h);
        for y in 0..h as i32 {
            for x in 0..w as i32 {
                let mut m = 255u8;
                for ky in -r..=r {
                    for kx in -r..=r {
                        let px = (x + kx).clamp(0, w as i32 - 1) as u32;
                        let py = (y + ky).clamp(0, h as i32 - 1) as u32;
                        m = m.min(cur.get_pixel(px, py)[0]);
                    }
                }
                eroded.put_pixel(x as u32, y as u32, Luma([m]));
            }
        }
        cur = eroded;
    }

    if blur_px > 0 {
        let r = blur_px as i32;
        for _ in 0..2 {
            let mut horiz = GrayImage::new(w, h);
            for y in 0..h {
                let mut sum = 0u32;
                let mut count = 0u32;
                for kx in -r..=r {
                    let px = kx.clamp(0, w as i32 - 1) as u32;
                    sum += cur.get_pixel(px, y)[0] as u32;
                    count += 1;
                }
                for x in 0..w as i32 {
                    horiz.put_pixel(x as u32, y, Luma([(sum / count) as u8]));
                    let out_x = (x - r).clamp(0, w as i32 - 1) as u32;
                    let in_x = (x + r + 1).clamp(0, w as i32 - 1) as u32;
                    sum = sum + cur.get_pixel(in_x, y)[0] as u32 - cur.get_pixel(out_x, y)[0] as u32;
                }
            }
            let mut vert = GrayImage::new(w, h);
            for x in 0..w {
                let mut sum = 0u32;
                let mut count = 0u32;
                for ky in -r..=r {
                    let py = ky.clamp(0, h as i32 - 1) as u32;
                    sum += horiz.get_pixel(x, py)[0] as u32;
                    count += 1;
                }
                for y in 0..h as i32 {
                    vert.put_pixel(x, y as u32, Luma([(sum / count) as u8]));
                    let out_y = (y - r).clamp(0, h as i32 - 1) as u32;
                    let in_y = (y + r + 1).clamp(0, h as i32 - 1) as u32;
                    sum = sum + horiz.get_pixel(x, in_y)[0] as u32 - horiz.get_pixel(x, out_y)[0] as u32;
                }
            }
            cur = vert;
        }
    }

    cur
}

/// Exact sRGB -> CIE-LAB conversion for perceptually uniform Reinhard skin-tone matching.
#[inline]
fn srgb_to_lab(r: u8, g: u8, b: u8) -> [f32; 3] {
    let lin = |v: u8| {
        let c = v as f32 / 255.0;
        if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
    };
    let rl = lin(r);
    let gl = lin(g);
    let bl = lin(b);

    let x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
    let y =  0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl;
    let z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;

    let f = |t: f32| if t > 0.008856 { t.cbrt() } else { 7.787 * t + 16.0 / 116.0 };
    let fx = f(x);
    let fy = f(y);
    let fz = f(z);
    [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
}

#[inline]
fn lab_to_srgb(l: f32, a: f32, b: f32) -> Rgb<u8> {
    let fy = (l + 16.0) / 116.0;
    let fx = fy + a / 500.0;
    let fz = fy - b / 200.0;

    let inv_f = |t: f32| {
        let t3 = t * t * t;
        if t3 > 0.008856 { t3 } else { (t - 16.0 / 116.0) / 7.787 }
    };
    let x = 0.95047 * inv_f(fx);
    let y = inv_f(fy);
    let z = 1.08883 * inv_f(fz);

    let rl =  3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
    let gl = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
    let bl =  0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

    let gamma = |c: f32| {
        let v = if c <= 0.0031308 { 12.92 * c } else { 1.055 * c.max(0.0).powf(1.0 / 2.4) - 0.055 };
        (v * 255.0).round().clamp(0.0, 255.0) as u8
    };
    Rgb([gamma(rl), gamma(gl), gamma(bl)])
}

/// Transfers mean & standard deviation of target skin color onto swapped crop inside masked region.
pub fn match_color(
    swapped: &mut RgbImage,
    target_crop: &RgbImage,
    mask: &GrayImage,
    mode: ColorTransferMode,
) {
    if mode == ColorTransferMode::None {
        return;
    }

    let (w, h) = swapped.dimensions();
    let mut s_sum = [0.0f64; 3];
    let mut t_sum = [0.0f64; 3];
    let mut s_sq = [0.0f64; 3];
    let mut t_sq = [0.0f64; 3];
    let mut count = 0.0f64;

    for y in 0..h {
        for x in 0..w {
            if mask.get_pixel(x, y)[0] < 128 {
                continue;
            }
            let sp = swapped.get_pixel(x, y);
            let tp = target_crop.get_pixel(x, y);
            let sc = match mode {
                ColorTransferMode::ReinhardLab => srgb_to_lab(sp[0], sp[1], sp[2]),
                ColorTransferMode::MeanStdRgb => [sp[0] as f32, sp[1] as f32, sp[2] as f32],
                ColorTransferMode::None => unreachable!(),
            };
            let tc = match mode {
                ColorTransferMode::ReinhardLab => srgb_to_lab(tp[0], tp[1], tp[2]),
                ColorTransferMode::MeanStdRgb => [tp[0] as f32, tp[1] as f32, tp[2] as f32],
                ColorTransferMode::None => unreachable!(),
            };
            for ch in 0..3 {
                s_sum[ch] += sc[ch] as f64;
                t_sum[ch] += tc[ch] as f64;
                s_sq[ch] += (sc[ch] as f64).powi(2);
                t_sq[ch] += (tc[ch] as f64).powi(2);
            }
            count += 1.0;
        }
    }

    if count < 64.0 {
        return;
    }

    let mut s_mean = [0.0f32; 3];
    let mut t_mean = [0.0f32; 3];
    let mut scale = [1.0f32; 3];
    for ch in 0..3 {
        s_mean[ch] = (s_sum[ch] / count) as f32;
        t_mean[ch] = (t_sum[ch] / count) as f32;
        let s_var = ((s_sq[ch] / count) - (s_mean[ch] as f64).powi(2)).max(1.0);
        let t_var = ((t_sq[ch] / count) - (t_mean[ch] as f64).powi(2)).max(1.0);
        // Clamp ratio to avoid extreme color cast shifts under dramatic shadows
        scale[ch] = (t_var.sqrt() / s_var.sqrt()).clamp(0.65, 1.45) as f32;
    }

    for y in 0..h {
        for x in 0..w {
            let sp = swapped.get_pixel(x, y);
            let out = match mode {
                ColorTransferMode::ReinhardLab => {
                    let lab = srgb_to_lab(sp[0], sp[1], sp[2]);
                    let nl = (lab[0] - s_mean[0]) * scale[0] + t_mean[0];
                    let na = (lab[1] - s_mean[1]) * scale[1] + t_mean[1];
                    let nb = (lab[2] - s_mean[2]) * scale[2] + t_mean[2];
                    lab_to_srgb(nl, na, nb)
                }
                ColorTransferMode::MeanStdRgb => {
                    let mut rgb = [0u8; 3];
                    for ch in 0..3 {
                        let v = (sp[ch] as f32 - s_mean[ch]) * scale[ch] + t_mean[ch];
                        rgb[ch] = v.round().clamp(0.0, 255.0) as u8;
                    }
                    Rgb(rgb)
                }
                ColorTransferMode::None => *sp,
            };
            swapped.put_pixel(x, y, out);
        }
    }
}

/// Projects the swapped & color-matched crop back onto `canvas` using the inverse Umeyama matrix.
pub fn composite_face_back(
    canvas: &mut RgbImage,
    face_crop: &RgbImage,
    mask: &GrayImage,
    m_target_to_crop: &Affine2D,
) {
    let crop_sz = face_crop.width() as f32;
    let cw = canvas.width();
    let ch = canvas.height();

    // Compute tight bounding box in target coordinates via transformed crop corners
    let Some(inv) = m_target_to_crop.inverse() else { return };
    let corners = [
        inv.apply(0.0, 0.0),
        inv.apply(crop_sz, 0.0),
        inv.apply(0.0, crop_sz),
        inv.apply(crop_sz, crop_sz),
    ];
    let min_x = corners.iter().map(|p| p.0).fold(f32::INFINITY, f32::min).floor().max(0.0) as u32;
    let min_y = corners.iter().map(|p| p.1).fold(f32::INFINITY, f32::min).floor().max(0.0) as u32;
    let max_x = corners.iter().map(|p| p.0).fold(f32::NEG_INFINITY, f32::max).ceil().min(cw as f32) as u32;
    let max_y = corners.iter().map(|p| p.1).fold(f32::NEG_INFINITY, f32::max).ceil().min(ch as f32) as u32;

    for y in min_y..max_y {
        for x in min_x..max_x {
            let (fx, fy) = m_target_to_crop.apply(x as f32, y as f32);
            if fx < 0.0 || fy < 0.0 || fx >= crop_sz - 1.0 || fy >= crop_sz - 1.0 {
                continue;
            }
            let alpha = mask.get_pixel(fx.round() as u32, fy.round() as u32)[0] as f32 / 255.0;
            if alpha <= 0.002 {
                continue;
            }
            let fg = sample_bilinear_rgb(face_crop, fx, fy);
            let bg = canvas.get_pixel(x, y);
            let r = (bg[0] as f32 * (1.0 - alpha) + fg[0] * alpha).round().clamp(0.0, 255.0) as u8;
            let g = (bg[1] as f32 * (1.0 - alpha) + fg[1] * alpha).round().clamp(0.0, 255.0) as u8;
            let b = (bg[2] as f32 * (1.0 - alpha) + fg[2] * alpha).round().clamp(0.0, 255.0) as u8;
            canvas.put_pixel(x, y, Rgb([r, g, b]));
        }
    }
}

pub fn select_mask(
    parser: Option<&mut FaceParser>,
    target_crop_512: &RgbImage,
    mask_type: MaskType,
    erode_px: u32,
    blur_px: u32,
) -> GrayImage {
    let raw = match (mask_type, parser) {
        (MaskType::Bisenet, Some(p)) => p
            .parse_face_mask(target_crop_512)
            .unwrap_or_else(|_| elliptical_mask(target_crop_512.width())),
        _ => elliptical_mask(target_crop_512.width()),
    };
    refine_mask(&raw, erode_px, blur_px)
}
