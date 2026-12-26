use std::sync::Arc;
use tokio::sync::{Mutex, Semaphore};

use crate::{config::AppConfig, jobs::JobStore, pipeline::FaceSwapEngine};

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    /// Mutex-guarded ONNX engine; inference runs on `tokio::task::spawn_blocking`.
    pub engine: Option<Arc<Mutex<FaceSwapEngine>>>,
    pub engine_load_error: Option<String>,
    pub semaphore: Arc<Semaphore>,
    pub jobs: Arc<JobStore>,
}

impl AppState {
    pub fn new(
        config: AppConfig,
        engine: Option<FaceSwapEngine>,
        engine_load_error: Option<String>,
    ) -> Self {
        let max_jobs = config.server.max_concurrent_jobs.max(1);
        Self {
            config: Arc::new(config),
            engine: engine.map(|e| Arc::new(Mutex::new(e))),
            engine_load_error,
            semaphore: Arc::new(Semaphore::new(max_jobs)),
            jobs: Arc::new(JobStore::new()),
        }
    }
}
