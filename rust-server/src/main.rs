mod api;
mod config;
mod error;
mod jobs;
mod pipeline;
mod state;

use std::net::SocketAddr;
use axum::extract::DefaultBodyLimit;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    services::ServeDir,
    trace::TraceLayer,
};
use tracing::{info, warn};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{config::AppConfig, pipeline::FaceSwapEngine, state::AppState};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "rustswap_server=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let cfg = AppConfig::load()?;
    info!(
        "Starting RustSwap server on {}:{} (EP: {:?})",
        cfg.server.host, cfg.server.port, cfg.runtime.execution_provider
    );

    let (engine, load_error) = match FaceSwapEngine::load(&cfg) {
        Ok(eng) => {
            info!("All required ONNX models loaded successfully.");
            (Some(eng), None)
        }
        Err(err) => {
            warn!(
                "Could not load ONNX models at startup ({err}). Server will still start so /api/health and /api/models remain inspectable. Run scripts/download_models.sh to download weights."
            );
            (None, Some(err.to_string()))
        }
    };

    let max_bytes = cfg.server.max_upload_mb * 1024 * 1024;
    let static_dir = cfg.server.static_dir.clone();
    let addr: SocketAddr = format!("{}:{}", cfg.server.host, cfg.server.port).parse()?;
    let state = AppState::new(cfg, engine, load_error);

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any)
        .expose_headers([
            "x-swap-elapsed-ms".parse().unwrap(),
            "x-swapped-faces".parse().unwrap(),
        ]);

    let mut app = api::routes::router()
        .layer(DefaultBodyLimit::max(max_bytes))
        .layer(cors)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    if let Some(dir) = static_dir.filter(|d| d.exists()) {
        info!("Serving static web studio from {:?}", dir);
        app = app.fallback_service(ServeDir::new(dir));
    }

    let listener = tokio::net::TcpListener::bind(addr).await?;
    info!("RustSwap listening at http://{addr}");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    info!("Shutdown signal received, exiting gracefully.");
}
