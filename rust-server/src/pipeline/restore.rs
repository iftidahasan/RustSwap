use image::{imageops::FilterType, Rgb, RgbImage};
use ndarray::{Array1, Array4};
use ort::{session::Session, value::TensorRef};

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestorerKind {
    Gfpgan,
    Codeformer,
}

/// High-resolution 512x512 face restoration model (`GFPGANv1.4.onnx` or `codeformer.onnx`)
/// that removes 128px/256px swap softness and restores pores, lashes, teeth, and hairline crispness.
pub struct FaceRestorer {
    session: Session,
    kind: RestorerKind,
    input_size: u32,
}

impl FaceRestorer {
    pub fn new(session: Session, kind: RestorerKind) -> Self {
        Self {
            session,
            kind,
            input_size: 512,
        }
    }

    pub fn kind(&self) -> RestorerKind {
        self.kind
    }

    /// Enhances a face crop and blends with original using `blend_weight` (0.0 = raw swap, 1.0 = full restore).
    pub fn restore(
        &mut self,
        face_crop: &RgbImage,
        blend_weight: f32,
        codeformer_fidelity: f32,
    ) -> Result<RgbImage, AppError> {
        let blend = blend_weight.clamp(0.0, 1.0);
        if blend <= 1e-3 {
            return Ok(face_crop.clone());
        }

        let sz = self.input_size;
        let resized = if face_crop.width() == sz && face_crop.height() == sz {
            face_crop.clone()
        } else {
            image::imageops::resize(face_crop, sz, sz, FilterType::CatmullRom)
        };

        // Normalize RGB -> [-1.0, 1.0] NCHW
        let mut tensor = Array4::<f32>::zeros((1, 3, sz as usize, sz as usize));
        for y in 0..sz {
            for x in 0..sz {
                let p = resized.get_pixel(x, y);
                tensor[[0, 0, y as usize, x as usize]] = (p[0] as f32 / 255.0 - 0.5) / 0.5;
                tensor[[0, 1, y as usize, x as usize]] = (p[1] as f32 / 255.0 - 0.5) / 0.5;
                tensor[[0, 2, y as usize, x as usize]] = (p[2] as f32 / 255.0 - 0.5) / 0.5;
            }
        }

        let input_ref = TensorRef::from_array_view(&tensor)
            .map_err(|e| AppError::Inference(format!("Restorer tensor error: {e}")))?;

        let outputs = match self.kind {
            RestorerKind::Gfpgan => self
                .session
                .run(ort::inputs![input_ref])
                .map_err(|e| AppError::Inference(format!("GFPGAN inference failed: {e}")))?,
            RestorerKind::Codeformer => {
                let w = Array1::<f64>::from_elem(1, codeformer_fidelity.clamp(0.0, 1.0) as f64);
                let w_ref = TensorRef::from_array_view(&w)
                    .map_err(|e| AppError::Inference(format!("CodeFormer weight tensor error: {e}")))?;
                self.session
                    .run(ort::inputs!["input" => input_ref, "weight" => w_ref])
                    .map_err(|e| AppError::Inference(format!("CodeFormer inference failed: {e}")))?
            }
        };

        let out = outputs[0]
            .try_extract_array::<f32>()
            .map_err(|e| AppError::Inference(format!("Restorer output extract error: {e}")))?;

        let mut enhanced = RgbImage::new(sz, sz);
        for y in 0..sz {
            for x in 0..sz {
                let base = resized.get_pixel(x, y);
                let er = ((out[[0, 0, y as usize, x as usize]].clamp(-1.0, 1.0) + 1.0) * 127.5);
                let eg = ((out[[0, 1, y as usize, x as usize]].clamp(-1.0, 1.0) + 1.0) * 127.5);
                let eb = ((out[[0, 2, y as usize, x as usize]].clamp(-1.0, 1.0) + 1.0) * 127.5);

                let r = (base[0] as f32 * (1.0 - blend) + er * blend).round().clamp(0.0, 255.0) as u8;
                let g = (base[1] as f32 * (1.0 - blend) + eg * blend).round().clamp(0.0, 255.0) as u8;
                let b = (base[2] as f32 * (1.0 - blend) + eb * blend).round().clamp(0.0, 255.0) as u8;
                enhanced.put_pixel(x, y, Rgb([r, g, b]));
            }
        }

        Ok(enhanced)
    }
}
