use nalgebra::{Matrix2, Matrix3, SVD, Vector2};
use image::{Rgb, RgbImage};
use serde::{Deserialize, Serialize};

/// Canonical 5-point facial landmarks (left eye, right eye, nose tip, left mouth, right mouth)
/// normalized for InsightFace 112x112 ArcFace alignment.
pub const ARCFACE_DST_112: [[f32; 2]; 5] = [
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041],
];

/// Canonical 5-point landmarks scaled to any square crop size (e.g. 128 for InSwapper, 512 for GFPGAN/CodeFormer).
/// InsightFace uses a +8px horizontal offset when scaling 112 -> 128 (or ratio * 8).
pub fn arcface_template(output_size: u32) -> [[f32; 2]; 5] {
    let (ratio, diff_x) = if output_size % 128 == 0 {
        (output_size as f32 / 128.0, 8.0 * (output_size as f32 / 128.0))
    } else {
        (output_size as f32 / 112.0, 0.0)
    };

    let mut out = [[0.0f32; 2]; 5];
    for i in 0..5 {
        out[i][0] = ARCFACE_DST_112[i][0] * ratio + diff_x;
        out[i][1] = ARCFACE_DST_112[i][1] * ratio;
    }
    out
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Affine2D {
    /// Row-major 2x3 affine matrix [[a, b, tx], [c, d, ty]]
    pub m: [[f32; 3]; 2],
}

impl Affine2D {
    pub fn to_matrix3(&self) -> Matrix3<f32> {
        Matrix3::new(
            self.m[0][0], self.m[0][1], self.m[0][2],
            self.m[1][0], self.m[1][1], self.m[1][2],
            0.0, 0.0, 1.0,
        )
    }

    pub fn inverse(&self) -> Option<Self> {
        let inv = self.to_matrix3().try_inverse()?;
        Some(Self {
            m: [
                [inv[(0, 0)], inv[(0, 1)], inv[(0, 2)]],
                [inv[(1, 0)], inv[(1, 1)], inv[(1, 2)]],
            ],
        })
    }

    #[inline]
    pub fn apply(&self, x: f32, y: f32) -> (f32, f32) {
        (
            self.m[0][0] * x + self.m[0][1] * y + self.m[0][2],
            self.m[1][0] * x + self.m[1][1] * y + self.m[1][2],
        )
    }
}

/// Exact Umeyama least-squares 2D similarity transform (rotation + uniform scale + translation).
/// Matches `skimage.transform.SimilarityTransform.estimate` used by InsightFace.
pub fn estimate_similarity_umeyama(src: &[[f32; 2]; 5], dst: &[[f32; 2]; 5]) -> Option<Affine2D> {
    let n = 5.0_f64;

    let mut src_mean = Vector2::<f64>::zeros();
    let mut dst_mean = Vector2::<f64>::zeros();
    for i in 0..5 {
        src_mean += Vector2::new(src[i][0] as f64, src[i][1] as f64);
        dst_mean += Vector2::new(dst[i][0] as f64, dst[i][1] as f64);
    }
    src_mean /= n;
    dst_mean /= n;

    let mut cov = Matrix2::<f64>::zeros();
    let mut src_var = 0.0_f64;
    for i in 0..5 {
        let s = Vector2::new(src[i][0] as f64, src[i][1] as f64) - src_mean;
        let d = Vector2::new(dst[i][0] as f64, dst[i][1] as f64) - dst_mean;
        src_var += s.norm_squared();
        cov += d * s.transpose();
    }
    cov /= n;
    src_var /= n;
    if src_var < 1e-8 {
        return None;
    }

    let svd = SVD::new(cov, true, true);
    let u = svd.u?;
    let v_t = svd.v_t?;
    let s = svd.singular_values;

    let mut d_sign = Matrix2::<f64>::identity();
    if (u * v_t).determinant() < 0.0 {
        d_sign[(1, 1)] = -1.0;
    }

    let rot = u * d_sign * v_t;
    let trace_ds = s[0] * d_sign[(0, 0)] + s[1] * d_sign[(1, 1)];
    let scale = trace_ds / src_var;
    let trans = dst_mean - scale * rot * src_mean;

    Some(Affine2D {
        m: [
            [(scale * rot[(0, 0)]) as f32, (scale * rot[(0, 1)]) as f32, trans[0] as f32],
            [(scale * rot[(1, 0)]) as f32, (scale * rot[(1, 1)]) as f32, trans[1] as f32],
        ],
    })
}

/// Bilinearly sample an RGB image at floating-point coordinates (clamp-to-edge).
#[inline]
pub fn sample_bilinear_rgb(img: &RgbImage, x: f32, y: f32) -> [f32; 3] {
    let w = img.width() as i32;
    let h = img.height() as i32;
    let x0 = x.floor() as i32;
    let y0 = y.floor() as i32;
    let fx = x - x0 as f32;
    let fy = y - y0 as f32;

    let get = |px: i32, py: i32| -> [f32; 3] {
        let cx = px.clamp(0, w - 1) as u32;
        let cy = py.clamp(0, h - 1) as u32;
        let p = img.get_pixel(cx, cy);
        [p[0] as f32, p[1] as f32, p[2] as f32]
    };

    let c00 = get(x0, y0);
    let c10 = get(x0 + 1, y0);
    let c01 = get(x0, y0 + 1);
    let c11 = get(x0 + 1, y0 + 1);

    let mut out = [0.0f32; 3];
    for ch in 0..3 {
        let top = c00[ch] + fx * (c10[ch] - c00[ch]);
        let bot = c01[ch] + fx * (c11[ch] - c01[ch]);
        out[ch] = top + fy * (bot - top);
    }
    out
}

/// Align a face crop from `src_img` into an `output_size x output_size` square using `m_src_to_dst`.
pub fn warp_face_crop(src_img: &RgbImage, m_src_to_dst: &Affine2D, output_size: u32) -> Option<RgbImage> {
    let inv = m_src_to_dst.inverse()?;
    let mut dst = RgbImage::new(output_size, output_size);

    for y in 0..output_size {
        for x in 0..output_size {
            let (sx, sy) = inv.apply(x as f32, y as f32);
            if sx < -0.5 || sy < -0.5 || sx > src_img.width() as f32 - 0.5 || sy > src_img.height() as f32 - 0.5 {
                dst.put_pixel(x, y, Rgb([0, 0, 0]));
                continue;
            }
            let c = sample_bilinear_rgb(src_img, sx, sy);
            dst.put_pixel(
                x,
                y,
                Rgb([
                    c[0].round().clamp(0.0, 255.0) as u8,
                    c[1].round().clamp(0.0, 255.0) as u8,
                    c[2].round().clamp(0.0, 255.0) as u8,
                ]),
            );
        }
    }
    Some(dst)
}
