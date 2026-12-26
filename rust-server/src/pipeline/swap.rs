use image::{Rgb, RgbImage};
use ndarray::{Array2, Array4};
use ort::{session::Session, value::TensorRef};

use crate::error::AppError;

/// ONNX wrapper for `inswapper_128.onnx` (and compatible 128x128 / 256x256 identity-injected swappers).
pub struct FaceSwapper {
    session: Session,
    input_size: u32,
}

impl FaceSwapper {
    pub fn new(session: Session, input_size: u32) -> Self {
        Self { session, input_size }
    }

    pub fn input_size(&self) -> u32 {
        self.input_size
    }

    /// Runs `passes` iterations of identity injection on an aligned `input_size x input_size` target crop.
    /// Multi-pass (`passes = 2`) strengthens source identity similarity on challenging side-angle poses.
    pub fn swap_aligned(
        &mut self,
        aligned_target: &RgbImage,
        source_latent: &Array2<f32>,
        passes: u8,
    ) -> Result<RgbImage, AppError> {
        let mut current = aligned_target.clone();
        let sz = self.input_size as usize;
        let run_count = passes.clamp(1, 3);

        for _ in 0..run_count {
            let mut img_tensor = Array4::<f32>::zeros((1, 3, sz, sz));
            for y in 0..self.input_size {
                for x in 0..self.input_size {
                    let p = current.get_pixel(x, y);
                    img_tensor[[0, 0, y as usize, x as usize]] = p[0] as f32 / 255.0;
                    img_tensor[[0, 1, y as usize, x as usize]] = p[1] as f32 / 255.0;
                    img_tensor[[0, 2, y as usize, x as usize]] = p[2] as f32 / 255.0;
                }
            }

            let target_ref = TensorRef::from_array_view(&img_tensor)
                .map_err(|e| AppError::Inference(format!("Swapper image tensor error: {e}")))?;
            let latent_ref = TensorRef::from_array_view(source_latent)
                .map_err(|e| AppError::Inference(format!("Swapper latent tensor error: {e}")))?;

            let outputs = self
                .session
                .run(ort::inputs![
                    "target" => target_ref,
                    "source" => latent_ref
                ])
                .map_err(|e| AppError::Inference(format!("Swapper inference failed: {e}")))?;

            let out = outputs[0]
                .try_extract_array::<f32>()
                .map_err(|e| AppError::Inference(format!("Swapper output extract error: {e}")))?;

            let mut next = RgbImage::new(self.input_size, self.input_size);
            for y in 0..self.input_size {
                for x in 0..self.input_size {
                    let r = (out[[0, 0, y as usize, x as usize]] * 255.0).round().clamp(0.0, 255.0) as u8;
                    let g = (out[[0, 1, y as usize, x as usize]] * 255.0).round().clamp(0.0, 255.0) as u8;
                    let b = (out[[0, 2, y as usize, x as usize]] * 255.0).round().clamp(0.0, 255.0) as u8;
                    next.put_pixel(x, y, Rgb([r, g, b]));
                }
            }
            current = next;
        }

        Ok(current)
    }
}
