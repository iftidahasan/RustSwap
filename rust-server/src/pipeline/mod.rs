pub mod align;
pub mod blend;
pub mod detect;
pub mod embed;
pub mod restore;
pub mod swap;

use std::time::Instant;
use image::{imageops::FilterType, RgbImage};
use ort::session::{builder::GraphOptimizationLevel, Session};
use serde::{Deserialize, Serialize};
use tracing::{info, warn};

use crate::{
    config::{AppConfig, ColorTransferMode, ExecutionProvider, MaskType},
    error::AppError,
    pipeline::{
        align::{arcface_template, estimate_similarity_umeyama, warp_face_crop},
        blend::{composite_face_back, match_color, select_mask, FaceParser},
        detect::{DetectedFace, ScrfdDetector},
        embed::ArcFaceEmbedder,
        restore::{FaceRestorer, RestorerKind},
        swap::FaceSwapper,
    },
};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SwapOptions {
    pub target_face_index: Option<usize>,
    pub swap_all_faces: bool,
    pub det_thresh: f32,
    pub nms_thresh: f32,
    pub swap_passes: u8,
    pub color_transfer: ColorTransferMode,
    pub mask_type: MaskType,
    pub mask_blur: u32,
    pub mask_erode: u32,
    pub restore_face: bool,
    pub restorer_blend: f32,
    pub codeformer_fidelity: f32,
}

impl From<&AppConfig> for SwapOptions {
    fn from(cfg: &AppConfig) -> Self {
        Self {
            target_face_index: Some(0),
            swap_all_faces: false,
            det_thresh: cfg.pipeline.det_thresh,
            nms_thresh: cfg.pipeline.nms_thresh,
            swap_passes: cfg.pipeline.swap_passes,
            color_transfer: cfg.pipeline.color_transfer,
            mask_type: cfg.pipeline.mask_type,
            mask_blur: cfg.pipeline.mask_blur,
            mask_erode: cfg.pipeline.mask_erode,
            restore_face: cfg.restorer_path().is_some(),
            restorer_blend: cfg.pipeline.restorer_blend,
            codeformer_fidelity: cfg.pipeline.codeformer_fidelity,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct SwapReport {
    pub elapsed_ms: u128,
    pub source_faces: usize,
    pub target_faces: usize,
    pub swapped_count: usize,
    pub mean_similarity_gain: Option<f32>,
    pub restorer_used: Option<String>,
    pub mask_used: String,
}

pub struct ModelStatus {
    pub detector_loaded: bool,
    pub recognizer_loaded: bool,
    pub swapper_loaded: bool,
    pub restorer_loaded: bool,
    pub parser_loaded: bool,
}

pub struct FaceSwapEngine {
    detector: ScrfdDetector,
    embedder: ArcFaceEmbedder,
    swapper: FaceSwapper,
    restorer: Option<FaceRestorer>,
    parser: Option<FaceParser>,
}

fn build_session(path: &std::path::Path, cfg: &AppConfig) -> anyhow::Result<Session> {
    let mut builder = Session::builder()?
        .with_optimization_level(GraphOptimizationLevel::Level3)?
        .with_intra_threads(cfg.runtime.intra_threads)?
        .with_inter_threads(cfg.runtime.inter_threads)?;

    // Configure hardware acceleration provider when compiled with matching feature flag.
    match cfg.runtime.execution_provider {
        #[cfg(feature = "cuda")]
        ExecutionProvider::Cuda => {
            builder = builder.with_execution_providers([
                ort::execution_providers::CUDAExecutionProvider::default()
                    .with_device_id(cfg.runtime.device_id)
                    .build(),
            ])?;
        }
        #[cfg(feature = "tensorrt")]
        ExecutionProvider::Tensorrt => {
            builder = builder.with_execution_providers([
                ort::execution_providers::TensorRTExecutionProvider::default()
                    .with_device_id(cfg.runtime.device_id)
                    .build(),
            ])?;
        }
        #[cfg(feature = "coreml")]
        ExecutionProvider::Coreml => {
            builder = builder.with_execution_providers([
                ort::execution_providers::CoreMLExecutionProvider::default().build(),
            ])?;
        }
        #[cfg(feature = "directml")]
        ExecutionProvider::Directml => {
            builder = builder.with_execution_providers([
                ort::execution_providers::DirectMLExecutionProvider::default()
                    .with_device_id(cfg.runtime.device_id)
                    .build(),
            ])?;
        }
        _ => {
            if cfg.runtime.execution_provider != ExecutionProvider::Cpu {
                warn!(
                    "Requested EP {:?} requires matching cargo feature flag; falling back to CPU.",
                    cfg.runtime.execution_provider
                );
            }
        }
    }

    let session = builder.commit_from_file(path)?;
    Ok(session)
}

impl FaceSwapEngine {
    pub fn load(cfg: &AppConfig) -> anyhow::Result<Self> {
        let det_path = cfg.detector_path();
        let rec_path = cfg.recognizer_path();
        let swp_path = cfg.swapper_path();

        info!("Loading SCRFD detector: {:?}", det_path);
        let detector = ScrfdDetector::new(build_session(&det_path, cfg)?, cfg.pipeline.det_size);

        info!("Loading ArcFace embedder: {:?}", rec_path);
        let embedder = ArcFaceEmbedder::new(
            build_session(&rec_path, cfg)?,
            cfg.models.emap_path.as_deref(),
        )?;

        info!("Loading face swapper: {:?}", swp_path);
        let swapper_sz = if cfg.models.swapper.contains("256") { 256 } else { 128 };
        let swapper = FaceSwapper::new(build_session(&swp_path, cfg)?, swapper_sz);

        let restorer = match cfg.restorer_path() {
            Some(p) if p.exists() => {
                let kind = if p.to_string_lossy().to_lowercase().contains("codeformer") {
                    RestorerKind::Codeformer
                } else {
                    RestorerKind::Gfpgan
                };
                info!("Loading face restorer ({:?}): {:?}", kind, p);
                Some(FaceRestorer::new(build_session(&p, cfg)?, kind))
            }
            Some(p) => {
                warn!("Restorer file not found ({:?}); continuing without restoration.", p);
                None
            }
            None => None,
        };

        let parser = match cfg.parser_path() {
            Some(p) if p.exists() => {
                info!("Loading BiSeNet face parser: {:?}", p);
                Some(FaceParser::new(build_session(&p, cfg)?))
            }
            Some(p) => {
                warn!("BiSeNet parser not found ({:?}); falling back to elliptical mask.", p);
                None
            }
            None => None,
        };

        Ok(Self {
            detector,
            embedder,
            swapper,
            restorer,
            parser,
        })
    }

    pub fn status(&self) -> ModelStatus {
        ModelStatus {
            detector_loaded: true,
            recognizer_loaded: true,
            swapper_loaded: true,
            restorer_loaded: self.restorer.is_some(),
            parser_loaded: self.parser.is_some(),
        }
    }

    pub fn detect(&mut self, img: &RgbImage, det_thresh: f32, nms_thresh: f32) -> Result<Vec<DetectedFace>, AppError> {
        self.detector.detect(img, det_thresh, nms_thresh)
    }

    /// Executes the full high-accuracy 6-stage face swap pipeline.
    pub fn swap(
        &mut self,
        source_img: &RgbImage,
        target_img: &RgbImage,
        opts: &SwapOptions,
    ) -> Result<(RgbImage, SwapReport), AppError> {
        let start = Instant::now();

        // 1. Detect faces & 5-point landmarks in source and target
        let src_faces = self.detector.detect(source_img, opts.det_thresh, opts.nms_thresh)?;
        if src_faces.is_empty() {
            return Err(AppError::NoFaceDetected("source"));
        }
        let tgt_faces = self.detector.detect(target_img, opts.det_thresh, opts.nms_thresh)?;
        if tgt_faces.is_empty() {
            return Err(AppError::NoFaceDetected("target"));
        }

        // 2. Extract ArcFace 512-dim identity embedding from largest/highest-confidence source face
        let src_face = &src_faces[0];
        let src_emb = self.embedder.extract_embedding(source_img, &src_face.kps)?;
        let src_latent = self.embedder.project_latent(&src_emb);

        let selected: Vec<&DetectedFace> = if opts.swap_all_faces {
            tgt_faces.iter().collect()
        } else {
            let idx = opts.target_face_index.unwrap_or(0).min(tgt_faces.len() - 1);
            vec![&tgt_faces[idx]]
        };

        let mut output = target_img.clone();
        let swap_sz = self.swapper.input_size();
        let tmpl_swap = arcface_template(swap_sz);
        let tmpl_512 = arcface_template(512);
        let mut swapped_count = 0usize;
        let mut restorer_name: Option<String> = None;

        for tgt_face in selected {
            // 3. Umeyama 2D similarity alignment to canonical swapper crop
            let Some(m_swap) = estimate_similarity_umeyama(&tgt_face.kps, &tmpl_swap) else { continue };
            let Some(aligned_swap) = warp_face_crop(&output, &m_swap, swap_sz) else { continue };

            // 4. Identity-injected swap (with optional multi-pass refinement)
            let swapped_low = self
                .swapper
                .swap_aligned(&aligned_swap, &src_latent, opts.swap_passes)?;

            // 5. Upscale to 512x512 restoration canvas and optionally enhance via GFPGAN / CodeFormer
            let Some(m_512) = estimate_similarity_umeyama(&tgt_face.kps, &tmpl_512) else { continue };
            let Some(target_crop_512) = warp_face_crop(&output, &m_512, 512) else { continue };
            let mut swapped_512 = image::imageops::resize(&swapped_low, 512, 512, FilterType::CatmullRom);

            if opts.restore_face {
                if let Some(ref mut restorer) = self.restorer {
                    swapped_512 = restorer.restore(
                        &swapped_512,
                        opts.restorer_blend,
                        opts.codeformer_fidelity,
                    )?;
                    restorer_name = Some(format!("{:?}", restorer.kind()));
                }
            }

            // 6. Occlusion-aware parsing mask + CIE-LAB color transfer + inverse-affine composite
            let mask = select_mask(
                self.parser.as_mut(),
                &target_crop_512,
                opts.mask_type,
                opts.mask_erode,
                opts.mask_blur,
            );
            match_color(&mut swapped_512, &target_crop_512, &mask, opts.color_transfer);
            composite_face_back(&mut output, &swapped_512, &mask, &m_512);
            swapped_count += 1;
        }

        let mask_used = if opts.mask_type == MaskType::Bisenet && self.parser.is_some() {
            "bisenet"
        } else {
            "elliptical"
        }
        .to_string();

        Ok((
            output,
            SwapReport {
                elapsed_ms: start.elapsed().as_millis(),
                source_faces: src_faces.len(),
                target_faces: tgt_faces.len(),
                swapped_count,
                mean_similarity_gain: None,
                restorer_used: restorer_name,
                mask_used,
            },
        ))
    }
}
