use image::{imageops::FilterType, RgbImage};
use ndarray::Array4;
use ort::{session::Session, value::TensorRef};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BBox {
    pub x1: f32,
    pub y1: f32,
    pub x2: f32,
    pub y2: f32,
}

impl BBox {
    pub fn area(&self) -> f32 {
        (self.x2 - self.x1).max(0.0) * (self.y2 - self.y1).max(0.0)
    }

    pub fn iou(&self, other: &BBox) -> f32 {
        let xx1 = self.x1.max(other.x1);
        let yy1 = self.y1.max(other.y1);
        let xx2 = self.x2.min(other.x2);
        let yy2 = self.y2.min(other.y2);
        let inter = (xx2 - xx1).max(0.0) * (yy2 - yy1).max(0.0);
        let union = self.area() + other.area() - inter;
        if union <= 1e-6 { 0.0 } else { inter / union }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedFace {
    pub index: usize,
    pub bbox: BBox,
    pub score: f32,
    /// Five-point landmarks: [left_eye, right_eye, nose_tip, left_mouth, right_mouth]
    pub kps: [[f32; 2]; 5],
}

/// SCRFD (`det_10g.onnx` / `det_500m.onnx`) multi-stride face detector + 5-point landmark extractor.
pub struct ScrfdDetector {
    session: Session,
    input_size: u32,
    fmc: usize,
    feat_strides: [usize; 3],
    num_anchors: usize,
    anchor_cache: HashMap<(usize, usize, usize), Vec<[f32; 2]>>,
}

impl ScrfdDetector {
    pub fn new(session: Session, input_size: u32) -> Self {
        let mut detector = Self {
            session,
            input_size,
            fmc: 3,
            feat_strides: [8, 16, 32],
            num_anchors: 2,
            anchor_cache: HashMap::new(),
        };
        detector.build_anchor_cache();
        detector
    }

    fn build_anchor_cache(&mut self) {
        let sz = self.input_size as usize;
        for &stride in &self.feat_strides {
            let h = sz / stride;
            let w = sz / stride;
            let mut centers = Vec::with_capacity(h * w * self.num_anchors);
            for y in 0..h {
                for x in 0..w {
                    for _ in 0..self.num_anchors {
                        centers.push([(x * stride) as f32, (y * stride) as f32]);
                    }
                }
            }
            self.anchor_cache.insert((h, w, stride), centers);
        }
    }

    /// Detects faces in `img`, returning results sorted by descending confidence/area.
    pub fn detect(
        &mut self,
        img: &RgbImage,
        score_thresh: f32,
        nms_thresh: f32,
    ) -> Result<Vec<DetectedFace>, AppError> {
        let (orig_w, orig_h) = img.dimensions();
        let target = self.input_size as f32;

        // Aspect-preserving letterbox resize
        let im_ratio = orig_h as f32 / orig_w as f32;
        let (new_w, new_h) = if im_ratio > 1.0 {
            ((target / im_ratio).round() as u32, self.input_size)
        } else {
            (self.input_size, (target * im_ratio).round() as u32)
        };
        let det_scale = new_h as f32 / orig_h as f32;

        let resized = image::imageops::resize(img, new_w, new_h, FilterType::Triangle);

        // Normalize into NCHW tensor using InsightFace mean=127.5, std=128.0
        let mut tensor = Array4::<f32>::zeros((1, 3, self.input_size as usize, self.input_size as usize));
        for y in 0..new_h {
            for x in 0..new_w {
                let p = resized.get_pixel(x, y);
                tensor[[0, 0, y as usize, x as usize]] = (p[0] as f32 - 127.5) / 128.0;
                tensor[[0, 1, y as usize, x as usize]] = (p[1] as f32 - 127.5) / 128.0;
                tensor[[0, 2, y as usize, x as usize]] = (p[2] as f32 - 127.5) / 128.0;
            }
        }

        let input_ref = TensorRef::from_array_view(&tensor)
            .map_err(|e| AppError::Inference(format!("SCRFD input tensor error: {e}")))?;

        let outputs = self
            .session
            .run(ort::inputs![input_ref])
            .map_err(|e| AppError::Inference(format!("SCRFD inference failed: {e}")))?;

        // Standard SCRFD output order: [scores_8, scores_16, scores_32, bboxes_8, ..., kps_8, ...]
        let mut candidates: Vec<DetectedFace> = Vec::new();
        for (idx, &stride) in self.feat_strides.iter().enumerate() {
            let scores = outputs[idx]
                .try_extract_array::<f32>()
                .map_err(|e| AppError::Inference(format!("SCRFD scores extract error: {e}")))?;
            let bboxes = outputs[idx + self.fmc]
                .try_extract_array::<f32>()
                .map_err(|e| AppError::Inference(format!("SCRFD bboxes extract error: {e}")))?;
            let kpss = outputs[idx + self.fmc * 2]
                .try_extract_array::<f32>()
                .map_err(|e| AppError::Inference(format!("SCRFD kps extract error: {e}")))?;

            let h = self.input_size as usize / stride;
            let w = self.input_size as usize / stride;
            let centers = &self.anchor_cache[&(h, w, stride)];

            let s_flat = scores.as_slice().unwrap_or(&[]);
            let b_flat = bboxes.as_slice().unwrap_or(&[]);
            let k_flat = kpss.as_slice().unwrap_or(&[]);

            let st = stride as f32;
            for (a, &center) in centers.iter().enumerate() {
                let score = s_flat.get(a).copied().unwrap_or(0.0);
                if score < score_thresh {
                    continue;
                }

                let b_base = a * 4;
                if b_base + 3 >= b_flat.len() {
                    continue;
                }
                let x1 = (center[0] - b_flat[b_base] * st) / det_scale;
                let y1 = (center[1] - b_flat[b_base + 1] * st) / det_scale;
                let x2 = (center[0] + b_flat[b_base + 2] * st) / det_scale;
                let y2 = (center[1] + b_flat[b_base + 3] * st) / det_scale;

                let k_base = a * 10;
                let mut kps = [[0.0f32; 2]; 5];
                if k_base + 9 < k_flat.len() {
                    for p in 0..5 {
                        kps[p][0] = (center[0] + k_flat[k_base + p * 2] * st) / det_scale;
                        kps[p][1] = (center[1] + k_flat[k_base + p * 2 + 1] * st) / det_scale;
                    }
                }

                candidates.push(DetectedFace {
                    index: 0,
                    bbox: BBox {
                        x1: x1.clamp(0.0, orig_w as f32),
                        y1: y1.clamp(0.0, orig_h as f32),
                        x2: x2.clamp(0.0, orig_w as f32),
                        y2: y2.clamp(0.0, orig_h as f32),
                    },
                    score,
                    kps,
                });
            }
        }

        // Greedy Non-Maximum Suppression
        candidates.sort_by(|a, b| b.score.total_cmp(&a.score));
        let mut kept: Vec<DetectedFace> = Vec::new();
        for cand in candidates {
            if kept.iter().all(|k| k.bbox.iou(&cand.bbox) <= nms_thresh) {
                kept.push(cand);
            }
        }

        for (i, face) in kept.iter_mut().enumerate() {
            face.index = i;
        }
        Ok(kept)
    }
}
