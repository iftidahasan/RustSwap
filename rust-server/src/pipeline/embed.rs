use image::RgbImage;
use ndarray::{Array2, Array4};
use ort::{session::Session, value::TensorRef};

use crate::{
    error::AppError,
    pipeline::align::{arcface_template, estimate_similarity_umeyama, warp_face_crop},
};

/// ArcFace (`w600k_r50.onnx`) 512-dimensional facial identity embedder.
pub struct ArcFaceEmbedder {
    session: Session,
    emap: Array2<f32>,
}

impl ArcFaceEmbedder {
    pub fn new(session: Session, emap_path: Option<&std::path::Path>) -> anyhow::Result<Self> {
        let emap = if let Some(path) = emap_path.filter(|p| p.exists()) {
            let bytes = std::fs::read(path)?;
            if bytes.len() != 512 * 512 * 4 {
                anyhow::bail!(
                    "Invalid emap matrix size: expected {} bytes (512x512 f32 LE), got {}",
                    512 * 512 * 4,
                    bytes.len()
                );
            }
            let data: Vec<f32> = bytes
                .chunks_exact(4)
                .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                .collect();
            Array2::from_shape_vec((512, 512), data)?
        } else {
            // Identity fallback if user provides a custom swapper without an external emap file.
            Array2::<f32>::eye(512)
        };

        Ok(Self { session, emap })
    }

    /// Computes raw L2-normalized 512-dim ArcFace embedding from an aligned face image.
    pub fn extract_embedding(
        &mut self,
        img: &RgbImage,
        landmarks: &[[f32; 2]; 5],
    ) -> Result<[f32; 512], AppError> {
        let dst = arcface_template(112);
        let affine = estimate_similarity_umeyama(landmarks, &dst)
            .ok_or_else(|| AppError::Inference("Failed to estimate Umeyama alignment for ArcFace".into()))?;
        let crop = warp_face_crop(img, &affine, 112)
            .ok_or_else(|| AppError::Inference("Failed to invert affine matrix for ArcFace crop".into()))?;

        // ArcFace normalization: (pixel - 127.5) / 127.5 in RGB NCHW layout
        let mut tensor = Array4::<f32>::zeros((1, 3, 112, 112));
        for y in 0..112 {
            for x in 0..112 {
                let p = crop.get_pixel(x, y);
                tensor[[0, 0, y as usize, x as usize]] = (p[0] as f32 - 127.5) / 127.5;
                tensor[[0, 1, y as usize, x as usize]] = (p[1] as f32 - 127.5) / 127.5;
                tensor[[0, 2, y as usize, x as usize]] = (p[2] as f32 - 127.5) / 127.5;
            }
        }

        let input_ref = TensorRef::from_array_view(&tensor)
            .map_err(|e| AppError::Inference(format!("ArcFace input tensor error: {e}")))?;
        let outputs = self
            .session
            .run(ort::inputs![input_ref])
            .map_err(|e| AppError::Inference(format!("ArcFace inference failed: {e}")))?;

        let arr = outputs[0]
            .try_extract_array::<f32>()
            .map_err(|e| AppError::Inference(format!("ArcFace output extract error: {e}")))?;
        let slice = arr.as_slice().unwrap_or(&[]);
        if slice.len() < 512 {
            return Err(AppError::Inference(format!(
                "Expected 512-dim ArcFace embedding, got {}",
                slice.len()
            )));
        }

        let mut emb = [0.0f32; 512];
        let mut norm_sq = 0.0f32;
        for i in 0..512 {
            emb[i] = slice[i];
            norm_sq += slice[i] * slice[i];
        }
        let norm = norm_sq.sqrt().max(1e-8);
        for v in &mut emb {
            *v /= norm;
        }
        Ok(emb)
    }

    /// Projects a normalized ArcFace vector through `emap` into InSwapper latent space (L2-normalized).
    pub fn project_latent(&self, emb: &[f32; 512]) -> Array2<f32> {
        let mut latent = Array2::<f32>::zeros((1, 512));
        let mut norm_sq = 0.0f32;
        for j in 0..512 {
            let mut sum = 0.0f32;
            for i in 0..512 {
                sum += emb[i] * self.emap[[i, j]];
            }
            latent[[0, j]] = sum;
            norm_sq += sum * sum;
        }
        let norm = norm_sq.sqrt().max(1e-8);
        for j in 0..512 {
            latent[[0, j]] /= norm;
        }
        latent
    }

    /// Cosine similarity between two L2-normalized embeddings (-1.0..=1.0).
    pub fn cosine_similarity(a: &[f32; 512], b: &[f32; 512]) -> f32 {
        a.iter().zip(b.iter()).map(|(x, y)| x * y).sum()
    }
}
