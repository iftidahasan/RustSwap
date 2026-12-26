# GitHub Repository Setup Kit — RustSwap

## Suggested Repository Name
`rustswap-server`

## Short About Description (English — under 160 chars)
High-accuracy web-based face swap server built with Rust, Axum & ONNX Runtime (SCRFD, ArcFace, InSwapper, GFPGAN/CodeFormer, BiSeNet) + Web Studio.

## Short About Description (Bengali)
Rust (Axum + ONNX Runtime) দিয়ে তৈরি হাই-একুরেসি ওয়েব-বেসড ফেস সোয়াপ সার্ভার এবং ইন্টার‍্যাক্টিভ অ্যালাইনমেন্ট ওয়েব স্টুডিও।

## Recommended GitHub Topics (Tags)
`rust` `axum` `onnx-runtime` `face-swap` `computer-vision` `insightface` `arcface` `gfpgan` `codeformer` `bisenet` `react` `typescript` `docker` `cuda`

## Social Preview Image
Upload `src/assets/images/github_banner_hero_1798317264249.jpg` under:
**GitHub Repo → Settings → General → Social preview → Edit → Upload an image**

## Initial Release Notes (`v0.1.0`)
- Standalone Rust (`Axum 0.8` + `Tokio` + `ort`) 6-stage face swap server under `rust-server/`
- SCRFD multi-stride detection, Umeyama 2D SVD alignment, ArcFace 512-d embedding + `emap` projection
- Optional `GFPGANv1.4` / `CodeFormer` 512×512 face restoration & `BiSeNet` occlusion-aware masking with Reinhard CIE-LAB color transfer
- Async job queue with SSE real-time progress stream
- CPU & CUDA 12 Dockerfiles, `docker-compose.yml`, and model download script
- Interactive React Web Studio with 5-point landmark alignment, Before/After slider, source code explorer, and one-click ZIP export
