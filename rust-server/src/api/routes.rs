use std::{convert::Infallible, io::Cursor, time::Duration};
use axum::{
    extract::{Multipart, Path, State},
    http::{header, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use futures_util::stream::Stream;
use image::{codecs::jpeg::JpegEncoder, codecs::png::PngEncoder, DynamicImage, ImageEncoder, RgbImage};
use serde_json::json;
use tokio_stream::{wrappers::BroadcastStream, StreamExt};

use crate::{
    config::{ColorTransferMode, MaskType},
    error::AppError,
    jobs::JobStatus,
    pipeline::SwapOptions,
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/models", get(models))
        .route("/api/detect", post(detect_faces))
        .route("/api/swap", post(swap_sync))
        .route("/api/jobs", post(create_swap_job))
        .route("/api/jobs/{id}", get(get_job))
        .route("/api/jobs/{id}/events", get(stream_job_events))
}

async fn health(State(state): State<AppState>) -> impl IntoResponse {
    let loaded = state.engine.is_some();
    Json(json!({
        "ok": true,
        "service": "rustswap-server",
        "version": env!("CARGO_PKG_VERSION"),
        "execution_provider": state.config.runtime.execution_provider,
        "engine_loaded": loaded,
        "load_error": state.engine_load_error,
        "max_concurrent_jobs": state.config.server.max_concurrent_jobs,
    }))
}

async fn models(State(state): State<AppState>) -> impl IntoResponse {
    let cfg = &state.config.models;
    let status = if let Some(ref eng) = state.engine {
        let e = eng.lock().await;
        let s = e.status();
        json!({
            "detector_loaded": s.detector_loaded,
            "recognizer_loaded": s.recognizer_loaded,
            "swapper_loaded": s.swapper_loaded,
            "restorer_loaded": s.restorer_loaded,
            "parser_loaded": s.parser_loaded,
        })
    } else {
        json!({
            "detector_loaded": false,
            "recognizer_loaded": false,
            "swapper_loaded": false,
            "restorer_loaded": false,
            "parser_loaded": false,
        })
    };

    Json(json!({
        "models_dir": cfg.models_dir,
        "configured": {
            "detector": cfg.detector,
            "recognizer": cfg.recognizer,
            "swapper": cfg.swapper,
            "restorer": cfg.restorer,
            "parser": cfg.parser,
        },
        "status": status,
        "pipeline_defaults": state.config.pipeline,
    }))
}

fn decode_rgb(bytes: &[u8], label: &str) -> Result<RgbImage, AppError> {
    let img: DynamicImage = image::load_from_memory(bytes)
        .map_err(|e| AppError::BadRequest(format!("Failed to decode {label} image: {e}")))?;
    Ok(img.to_rgb8())
}

fn encode_image(img: &RgbImage, format: &str, jpeg_quality: u8) -> Result<(Vec<u8>, &'static str), AppError> {
    let mut buf = Vec::new();
    match format.to_lowercase().as_str() {
        "png" => {
            PngEncoder::new(Cursor::new(&mut buf)).write_image(
                img.as_raw(),
                img.width(),
                img.height(),
                image::ExtendedColorType::Rgb8,
            )?;
            Ok((buf, "image/png"))
        }
        _ => {
            JpegEncoder::new_with_quality(Cursor::new(&mut buf), jpeg_quality).encode(
                img.as_raw(),
                img.width(),
                img.height(),
                image::ExtendedColorType::Rgb8,
            )?;
            Ok((buf, "image/jpeg"))
        }
    }
}

struct ParsedSwapMultipart {
    source_bytes: Vec<u8>,
    target_bytes: Vec<u8>,
    format: String,
    return_json: bool,
    options: SwapOptions,
}

async fn parse_swap_multipart(
    mut multipart: Multipart,
    state: &AppState,
) -> Result<ParsedSwapMultipart, AppError> {
    let mut source_bytes: Option<Vec<u8>> = None;
    let mut target_bytes: Option<Vec<u8>> = None;
    let mut format = "png".to_string();
    let mut return_json = false;
    let mut options = SwapOptions::from(state.config.as_ref());

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("Multipart error: {e}")))?
    {
        let name = field.name().unwrap_or_default().to_string();
        match name.as_str() {
            "source" | "source_image" => {
                source_bytes = Some(
                    field
                        .bytes()
                        .await
                        .map_err(|e| AppError::BadRequest(format!("Source read error: {e}")))?
                        .to_vec(),
                );
            }
            "target" | "target_image" => {
                target_bytes = Some(
                    field
                        .bytes()
                        .await
                        .map_err(|e| AppError::BadRequest(format!("Target read error: {e}")))?
                        .to_vec(),
                );
            }
            "format" => {
                if let Ok(t) = field.text().await {
                    format = t.trim().to_lowercase();
                }
            }
            "response" => {
                if let Ok(t) = field.text().await {
                    return_json = t.trim().eq_ignore_ascii_case("json");
                }
            }
            "swap_all_faces" => {
                if let Ok(t) = field.text().await {
                    options.swap_all_faces = t == "true" || t == "1";
                }
            }
            "target_face_index" => {
                if let Ok(t) = field.text().await {
                    options.target_face_index = t.parse().ok();
                }
            }
            "det_thresh" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<f32>() {
                        options.det_thresh = v.clamp(0.1, 0.95);
                    }
                }
            }
            "swap_passes" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<u8>() {
                        options.swap_passes = v.clamp(1, 3);
                    }
                }
            }
            "color_transfer" => {
                if let Ok(t) = field.text().await {
                    options.color_transfer = match t.trim().to_lowercase().as_str() {
                        "none" | "off" => ColorTransferMode::None,
                        "mean_std_rgb" | "rgb" => ColorTransferMode::MeanStdRgb,
                        _ => ColorTransferMode::ReinhardLab,
                    };
                }
            }
            "mask_type" => {
                if let Ok(t) = field.text().await {
                    options.mask_type = match t.trim().to_lowercase().as_str() {
                        "elliptical" => MaskType::Elliptical,
                        _ => MaskType::Bisenet,
                    };
                }
            }
            "mask_blur" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<u32>() {
                        options.mask_blur = v.clamp(0, 48);
                    }
                }
            }
            "restore_face" => {
                if let Ok(t) = field.text().await {
                    options.restore_face = t == "true" || t == "1";
                }
            }
            "restorer_blend" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<f32>() {
                        options.restorer_blend = v.clamp(0.0, 1.0);
                    }
                }
            }
            "codeformer_fidelity" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<f32>() {
                        options.codeformer_fidelity = v.clamp(0.0, 1.0);
                    }
                }
            }
            _ => {}
        }
    }

    let source_bytes = source_bytes.ok_or_else(|| AppError::BadRequest("Missing 'source' image field".into()))?;
    let target_bytes = target_bytes.ok_or_else(|| AppError::BadRequest("Missing 'target' image field".into()))?;

    Ok(ParsedSwapMultipart {
        source_bytes,
        target_bytes,
        format,
        return_json,
        options,
    })
}

async fn detect_faces(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    let engine = state.engine.clone().ok_or_else(|| {
        AppError::ModelMissing(
            state
                .engine_load_error
                .clone()
                .unwrap_or_else(|| "ONNX models are not loaded.".into()),
        )
    })?;

    let mut image_bytes: Option<Vec<u8>> = None;
    let mut det_thresh = state.config.pipeline.det_thresh;
    let nms_thresh = state.config.pipeline.nms_thresh;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("Multipart error: {e}")))?
    {
        match field.name().unwrap_or_default() {
            "image" | "file" => {
                image_bytes = Some(
                    field
                        .bytes()
                        .await
                        .map_err(|e| AppError::BadRequest(format!("Read error: {e}")))?
                        .to_vec(),
                );
            }
            "det_thresh" => {
                if let Ok(t) = field.text().await {
                    if let Ok(v) = t.parse::<f32>() {
                        det_thresh = v.clamp(0.1, 0.95);
                    }
                }
            }
            _ => {}
        }
    }

    let bytes = image_bytes.ok_or_else(|| AppError::BadRequest("Missing 'image' field".into()))?;
    let rgb = decode_rgb(&bytes, "input")?;
    let (w, h) = rgb.dimensions();

    let _permit = state
        .semaphore
        .acquire()
        .await
        .map_err(|_| AppError::Internal("Semaphore closed".into()))?;

    let mut guard = engine.lock().await;
    let faces = guard.detect(&rgb, det_thresh, nms_thresh)?;
    Ok(Json(json!({
        "ok": true,
        "width": w,
        "height": h,
        "count": faces.len(),
        "faces": faces,
    })))
}

async fn swap_sync(
    State(state): State<AppState>,
    multipart: Multipart,
) -> Result<Response, AppError> {
    let engine = state.engine.clone().ok_or_else(|| {
        AppError::ModelMissing(
            state
                .engine_load_error
                .clone()
                .unwrap_or_else(|| "Run scripts/download_models.sh to fetch ONNX weights.".into()),
        )
    })?;

    let parsed = parse_swap_multipart(multipart, &state).await?;
    let src_rgb = decode_rgb(&parsed.source_bytes, "source")?;
    let tgt_rgb = decode_rgb(&parsed.target_bytes, "target")?;

    let _permit = state
        .semaphore
        .acquire()
        .await
        .map_err(|_| AppError::Internal("Semaphore closed".into()))?;

    let mut guard = engine.lock().await;
    let (result_rgb, report) = guard.swap(&src_rgb, &tgt_rgb, &parsed.options)?;
    drop(guard);

    let (bytes, mime) = encode_image(&result_rgb, &parsed.format, state.config.pipeline.jpeg_quality)?;

    if parsed.return_json {
        let data_url = format!("data:{mime};base64,{}", BASE64.encode(&bytes));
        Ok(Json(json!({
            "ok": true,
            "report": report,
            "mime_type": mime,
            "image": data_url,
        }))
        .into_response())
    } else {
        let mut resp = (StatusCode::OK, bytes).into_response();
        resp.headers_mut()
            .insert(header::CONTENT_TYPE, mime.parse().unwrap());
        resp.headers_mut().insert(
            "X-Swap-Elapsed-Ms",
            report.elapsed_ms.to_string().parse().unwrap(),
        );
        resp.headers_mut().insert(
            "X-Swapped-Faces",
            report.swapped_count.to_string().parse().unwrap(),
        );
        Ok(resp)
    }
}

async fn create_swap_job(
    State(state): State<AppState>,
    multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    let parsed = parse_swap_multipart(multipart, &state).await?;
    let (job_id, record) = state.jobs.create();
    let job_id_bg = job_id.clone();
    let state_bg = state.clone();

    tokio::spawn(async move {
        let Some(engine) = state_bg.engine.clone() else {
            state_bg.jobs.update(&job_id_bg, |j| {
                j.status = JobStatus::Failed;
                j.stage = "models_missing".into();
                j.error = state_bg.engine_load_error.clone();
            });
            return;
        };

        state_bg.jobs.update(&job_id_bg, |j| {
            j.status = JobStatus::Running;
            j.progress = 20;
            j.stage = "decoding_images".into();
        });

        let src_rgb = match decode_rgb(&parsed.source_bytes, "source") {
            Ok(i) => i,
            Err(e) => {
                state_bg.jobs.update(&job_id_bg, |j| {
                    j.status = JobStatus::Failed;
                    j.stage = "failed".into();
                    j.error = Some(e.to_string());
                });
                return;
            }
        };
        let tgt_rgb = match decode_rgb(&parsed.target_bytes, "target") {
            Ok(i) => i,
            Err(e) => {
                state_bg.jobs.update(&job_id_bg, |j| {
                    j.status = JobStatus::Failed;
                    j.stage = "failed".into();
                    j.error = Some(e.to_string());
                });
                return;
            }
        };

        let _permit = match state_bg.semaphore.acquire().await {
            Ok(p) => p,
            Err(_) => return,
        };

        state_bg.jobs.update(&job_id_bg, |j| {
            j.progress = 55;
            j.stage = "running_onnx_pipeline".into();
        });

        let mut guard = engine.lock().await;
        match guard.swap(&src_rgb, &tgt_rgb, &parsed.options) {
            Ok((out_rgb, report)) => {
                drop(guard);
                match encode_image(&out_rgb, &parsed.format, state_bg.config.pipeline.jpeg_quality) {
                    Ok((bytes, mime)) => {
                        let data_url = format!("data:{mime};base64,{}", BASE64.encode(&bytes));
                        state_bg.jobs.update(&job_id_bg, |j| {
                            j.status = JobStatus::Completed;
                            j.progress = 100;
                            j.stage = "completed".into();
                            j.report = Some(report);
                            j.result_data_url = Some(data_url);
                        });
                    }
                    Err(e) => {
                        state_bg.jobs.update(&job_id_bg, |j| {
                            j.status = JobStatus::Failed;
                            j.stage = "encode_failed".into();
                            j.error = Some(e.to_string());
                        });
                    }
                }
            }
            Err(e) => {
                state_bg.jobs.update(&job_id_bg, |j| {
                    j.status = JobStatus::Failed;
                    j.stage = "failed".into();
                    j.error = Some(e.to_string());
                });
            }
        }
    });

    Ok((StatusCode::ACCEPTED, Json(record)))
}

async fn get_job(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let record = state
        .jobs
        .get(&id)
        .ok_or_else(|| AppError::NotFound(format!("Job {id} not found")))?;
    Ok(Json(record))
}

async fn stream_job_events(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, AppError> {
    let rx = state
        .jobs
        .subscribe(&id)
        .ok_or_else(|| AppError::NotFound(format!("Job {id} not found")))?;

    let stream = BroadcastStream::new(rx).filter_map(|msg| match msg {
        Ok(record) => {
            let data = serde_json::to_string(&record).unwrap_or_default();
            Some(Ok(Event::default().event("job").data(data)))
        }
        Err(_) => None,
    });

    Ok(Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(10))))
}
