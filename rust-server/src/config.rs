use std::path::PathBuf;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AppConfig {
    pub server: ServerConfig,
    pub runtime: RuntimeConfig,
    pub models: ModelsConfig,
    pub pipeline: PipelineDefaults,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ServerConfig {
    pub host: String,
    pub port: u16,
    pub max_upload_mb: usize,
    pub max_concurrent_jobs: usize,
    pub cors_allow_origin: String,
    pub static_dir: Option<PathBuf>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RuntimeConfig {
    pub execution_provider: ExecutionProvider,
    pub device_id: i32,
    pub intra_threads: usize,
    pub inter_threads: usize,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ExecutionProvider {
    Cpu,
    Cuda,
    Tensorrt,
    Coreml,
    Directml,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModelsConfig {
    pub models_dir: PathBuf,
    pub detector: String,
    pub recognizer: String,
    pub swapper: String,
    pub restorer: Option<String>,
    pub parser: Option<String>,
    pub emap_path: Option<PathBuf>,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ColorTransferMode {
    None,
    ReinhardLab,
    MeanStdRgb,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MaskType {
    Elliptical,
    Bisenet,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipelineDefaults {
    pub det_size: u32,
    pub det_thresh: f32,
    pub nms_thresh: f32,
    pub swap_passes: u8,
    pub color_transfer: ColorTransferMode,
    pub mask_type: MaskType,
    pub mask_blur: u32,
    pub mask_erode: u32,
    pub restorer_blend: f32,
    pub codeformer_fidelity: f32,
    pub jpeg_quality: u8,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig {
                host: "0.0.0.0".to_string(),
                port: 8080,
                max_upload_mb: 25,
                max_concurrent_jobs: 2,
                cors_allow_origin: "*".to_string(),
                static_dir: Some(PathBuf::from("./public")),
            },
            runtime: RuntimeConfig {
                execution_provider: ExecutionProvider::Cpu,
                device_id: 0,
                intra_threads: 4,
                inter_threads: 2,
            },
            models: ModelsConfig {
                models_dir: PathBuf::from("./models"),
                detector: "det_10g.onnx".to_string(),
                recognizer: "w600k_r50.onnx".to_string(),
                swapper: "inswapper_128.onnx".to_string(),
                restorer: Some("GFPGANv1.4.onnx".to_string()),
                parser: Some("face_parsing.onnx".to_string()),
                emap_path: Some(PathBuf::from("./models/emap_512x512.bin")),
            },
            pipeline: PipelineDefaults {
                det_size: 640,
                det_thresh: 0.50,
                nms_thresh: 0.40,
                swap_passes: 1,
                color_transfer: ColorTransferMode::ReinhardLab,
                mask_type: MaskType::Bisenet,
                mask_blur: 14,
                mask_erode: 2,
                restorer_blend: 0.72,
                codeformer_fidelity: 0.65,
                jpeg_quality: 94,
            },
        }
    }
}

impl AppConfig {
    pub fn load() -> anyhow::Result<Self> {
        let path = std::env::var("RUSTSWAP_CONFIG").unwrap_or_else(|_| "config.toml".to_string());
        let mut cfg = if std::path::Path::new(&path).exists() {
            let raw = std::fs::read_to_string(&path)?;
            toml::from_str::<AppConfig>(&raw)?
        } else {
            Self::default()
        };

        if let Ok(port) = std::env::var("RUSTSWAP_PORT") {
            cfg.server.port = port.parse()?;
        }
        if let Ok(host) = std::env::var("RUSTSWAP_HOST") {
            cfg.server.host = host;
        }
        if let Ok(dir) = std::env::var("RUSTSWAP_MODELS_DIR") {
            cfg.models.models_dir = PathBuf::from(dir);
        }
        if let Ok(ep) = std::env::var("RUSTSWAP_EP") {
            cfg.runtime.execution_provider = match ep.to_lowercase().as_str() {
                "cuda" => ExecutionProvider::Cuda,
                "tensorrt" => ExecutionProvider::Tensorrt,
                "coreml" => ExecutionProvider::Coreml,
                "directml" => ExecutionProvider::Directml,
                _ => ExecutionProvider::Cpu,
            };
        }
        Ok(cfg)
    }

    pub fn detector_path(&self) -> PathBuf {
        self.models.models_dir.join(&self.models.detector)
    }

    pub fn recognizer_path(&self) -> PathBuf {
        self.models.models_dir.join(&self.models.recognizer)
    }

    pub fn swapper_path(&self) -> PathBuf {
        self.models.models_dir.join(&self.models.swapper)
    }

    pub fn restorer_path(&self) -> Option<PathBuf> {
        self.models
            .restorer
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(|name| self.models.models_dir.join(name))
    }

    pub fn parser_path(&self) -> Option<PathBuf> {
        self.models
            .parser
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(|name| self.models.models_dir.join(name))
    }
}
