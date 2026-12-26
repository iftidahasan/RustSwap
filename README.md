<div align="center">
  <img src="src/assets/images/github_banner_hero_1798317264249.jpg" alt="RustSwap Banner" width="100%" />

  # RustSwap

  **High-Accuracy Web-Based Face Swap Server in Rust (`Axum` + `ONNX Runtime`) & Interactive Alignment Studio**

  ![Rust](https://img.shields.io/badge/Rust-1.82+-E06C3A?style=flat-square&logo=rust&logoColor=white)
  ![Axum](https://img.shields.io/badge/Axum-0.8-232833?style=flat-square)
  ![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-ort_v2-232833?style=flat-square)
  ![React](https://img.shields.io/badge/React-19-232833?style=flat-square&logo=react&logoColor=61DAFB)
  ![License](https://img.shields.io/badge/License-MIT-232833?style=flat-square)

  *A production-oriented, memory-safe Rust inference server combining SCRFD detection, Umeyama 5-point SVD alignment, ArcFace 512-d identity embeddings, InSwapper/HyperSwap synthesis, GFPGAN/CodeFormer restoration, and BiSeNet occlusion-aware CIE-LAB color blending.*

</div>

---

## বাংলা পরিচিতি

**RustSwap** একটি হাই-একুরেসি ওয়েব-বেসড **Rust ফেস সোয়াপ ওয়েব সার্ভার** (`Axum` + `Tokio` + `ONNX Runtime`) এবং সাথে একটি ইন্টার‍্যাক্টিভ **React ওয়েব স্টুডিও**। কোনো পেইড থার্ড-পার্টি API ছাড়াই আপনি এটি নিজের মেশিন, NVIDIA GPU সার্ভার, Apple Silicon বা Docker কন্টেইনারে সম্পূর্ণ সেল্ফ-হোস্ট করতে পারবেন।

---

## Pipeline Architecture

<p align="center">
  <img src="src/assets/images/screenshot_pipeline_diagram_1798317262970.jpg" alt="RustSwap 6-Stage Pipeline Architecture" width="100%" />
</p>

| Stage | Module | Model / Algorithm | Purpose |
| :--- | :--- | :--- | :--- |
| **01. Detection** | `src/pipeline/detect.rs` | SCRFD (`det_10g.onnx`) | Multi-stride (`8/16/32`) anchor decoding, NMS, and 5-point facial landmarks |
| **02. Alignment** | `src/pipeline/align.rs` | Umeyama 2D SVD (`nalgebra`) | Reflection-free similarity transform matching InsightFace canonical templates |
| **03. Identity** | `src/pipeline/embed.rs` | ArcFace (`w600k_r50.onnx`) | 512-dim L2-normalized embedding + `emap` latent matrix projection |
| **04. Synthesis** | `src/pipeline/swap.rs` | `inswapper_128.onnx` / `256` | Identity-injected swapping with multi-pass refinement (`1–3×`) |
| **05. Restoration** | `src/pipeline/restore.rs` | `GFPGANv1.4` / `CodeFormer` | 512×512 pore, eye, lash, and hairline enhancement with fidelity blend `w` |
| **06. Blending** | `src/pipeline/blend.rs` | BiSeNet + Reinhard CIE-LAB | Occlusion-aware mask (preserves glasses/hair/hands) + natural skin-tone matching |

---

## Key Features

- **Memory-safe Rust backend (`rust-server/`)**: Built with `axum 0.8`, `tokio`, `tower-http`, `ort`, `nalgebra`, and `ndarray`.
- **Hardware acceleration profiles**: CPU (default), `cuda`, `tensorrt`, `coreml`, and `directml` via Cargo feature flags.
- **Synchronous & async job APIs**: Direct `POST /api/swap` multipart endpoint plus bounded queue jobs (`POST /api/jobs`) with SSE progress streaming (`GET /api/jobs/{id}/events`).
- **Interactive Web Studio**:
  - Upload Source & Target images or test built-in studio portraits.
  - Drag the 5 facial landmark pins directly for pixel-accurate **Umeyama 2D alignment & Reinhard LAB color-match preview** right inside the browser.
  - Connect to your live self-hosted Rust server URL (`http://127.0.0.1:8080`) for real ONNX inference.
  - Interactive Before/After comparison slider, zoom (`1×` / `1.5×` / `2×`), side-by-side mode, PNG export, and local history.
  - Built-in **Source Code Explorer** & one-click **`rustswap-server.zip`** exporter.
  - Live `config.toml` & `cURL / JavaScript / Python` snippet generator.

---

## Quick Start

### 1. Run the Rust Face Swap Server

```bash
cd rust-server
cp config.example.toml config.toml

# Download required ONNX weights & extract the 512x512 emap matrix
chmod +x scripts/download_models.sh
./scripts/download_models.sh ./models

# Build & run (CPU)
cargo run --release

# Or build & run with NVIDIA CUDA 12 GPU acceleration
cargo run --release --features cuda
```

### 2. Run with Docker Compose

```bash
cd rust-server

# NVIDIA GPU (CUDA 12 + cuDNN)
docker compose up --build

# CPU fallback profile
docker compose --profile cpu up --build
```

### 3. Run the Interactive Web Studio

```bash
npm install
npm run dev
# Open http://localhost:3000
```

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server health, execution provider, and ONNX engine load state |
| `GET` | `/api/models` | Active model paths and default pipeline configuration |
| `POST` | `/api/detect` | Returns bounding boxes and 5-point landmarks for an uploaded image |
| `POST` | `/api/swap` | Synchronous `multipart/form-data` face swap (`png` / `jpeg` or JSON base64) |
| `POST` | `/api/jobs` | Enqueue an asynchronous batch swap job (`202 Accepted`) |
| `GET` | `/api/jobs/{id}` | Fetch job status, timing report, and result |
| `GET` | `/api/jobs/{id}/events` | Server-Sent Events (SSE) real-time progress stream |

### Example `cURL` Request

```bash
curl -X POST "http://127.0.0.1:8080/api/swap" \
  -F "source=@source.jpg" \
  -F "target=@target.jpg" \
  -F "format=png" \
  -F "color_transfer=reinhard_lab" \
  -F "mask_type=bisenet" \
  -F "restore_face=true" \
  -F "restorer_blend=0.72" \
  --output result.png
```

---

## Repository Structure

```text
.
├── rust-server/                  # Standalone Rust (Axum + ort) inference server
│   ├── Cargo.toml
│   ├── config.example.toml
│   ├── Dockerfile / Dockerfile.cuda
│   ├── docker-compose.yml
│   ├── scripts/
│   │   ├── download_models.sh    # Fetches SCRFD, ArcFace, InSwapper, GFPGAN, BiSeNet
│   │   └── extract_emap.py       # Extracts 512x512 emap matrix from inswapper_128.onnx
│   └── src/
│       ├── main.rs               # Axum server, CORS, body limits, graceful shutdown
│       ├── api/routes.rs         # REST & SSE endpoints
│       ├── config.rs / error.rs / jobs.rs / state.rs
│       └── pipeline/             # align, detect, embed, swap, restore, blend
├── src/                          # React 19 + Tailwind v4 Web Studio frontend
├── server.ts                     # Express host with Vite middleware & ZIP bundler
├── GITHUB_METADATA.md            # Copy-paste repo name, descriptions, and topics
└── .github/                      # CI workflow and issue template
```

---

## Responsible Use

This project is intended strictly for lawful, consensual creative workflows, research, and developer education. Do not use this software to generate deceptive, harmful, or non-consensual imagery.

## License

Released under the [MIT License](LICENSE).
