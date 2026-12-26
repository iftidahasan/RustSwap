# RustSwap Server (`Axum` + `ONNX Runtime`)

একটি দ্রুত, মেমোরি-সেফ এবং হাই-একুরেসি ওয়েব-বেসড **Rust ফেস সোয়াপ সার্ভার**।

## পাইপলাইন আর্কিটেকচার (৬ ধাপ)

1. **SCRFD Detection (`det_10g.onnx`)**: মাল্টি-স্ট্রাইড (`8/16/32`) অ্যাঙ্কর ডিকোডিং + NMS + ৫-পয়েন্ট ফেসিয়াল ল্যান্ডমার্ক।
2. **Umeyama 2D Similarity Alignment (`nalgebra` SVD)**: ইনসাইটফেস-সমান নির্ভুল রোটেশন, ইউনিফর্ম স্কেল ও ট্রান্সলেশন ম্যাট্রিক্স।
3. **ArcFace Identity Embedding (`w600k_r50.onnx`)**: ৫১২-ডাইমেনশনাল L2-নরমালাইজড আইডেন্টিটি ভেক্টর + `emap` লেটেন্ট প্রোজেকশন।
4. **Identity-Injected Swap (`inswapper_128.onnx`)**: মাল্টি-পাস (`1–3x`) আইডেন্টিটি রিফাইনমেন্ট সাপোর্ট।
5. **512×512 Face Restoration (`GFPGANv1.4.onnx` / `codeformer.onnx`)**: সূক্ষ্ম ত্বকের টেক্সচার, চোখ ও চুলের ডিটেইল পুনরুদ্ধার (`restorer_blend` ও `codeformer_fidelity`)।
6. **BiSeNet Occlusion Mask + Reinhard CIE-LAB Color Match**: চশমা, চুল ও হাত অক্ষুণ্ণ রেখে স্বাভাবিক স্কিন-টোন ও লাইটিং ব্লেন্ডিং।

## দ্রুত চালু করুন (Quick Start)

```bash
# ১. কনফিগ ফাইল কপি করুন
cp config.example.toml config.toml

# ২. ONNX মডেল ও emap ম্যাট্রিক্স ডাউনলোড করুন
chmod +x scripts/download_models.sh
./scripts/download_models.sh ./models

# ৩. সার্ভার রান করুন (CPU)
cargo run --release

# অথবা NVIDIA CUDA GPU সহ রান করুন
cargo run --release --features cuda
```

## Docker Deployment

```bash
# NVIDIA GPU সহ
docker compose up --build

# CPU মোডে
docker compose --profile cpu up --build
```

## API Endpoints

- `GET  /api/health` — সার্ভার ও ONNX ইঞ্জিন স্ট্যাটাস
- `GET  /api/models` — লোড হওয়া মডেল ও ডিফল্ট পাইপলাইন সেটিংস
- `POST /api/detect` — `multipart/form-data` (`image`) -> বাউন্ডিং বক্স + ৫-পয়েন্ট ল্যান্ডমার্ক JSON
- `POST /api/swap` — `multipart/form-data` (`source`, `target`, অপশনাল `response=json`, `format=png|jpeg`, `color_transfer`, `mask_type`, `restore_face`, `restorer_blend`, `swap_passes`, `swap_all_faces`)
- `POST /api/jobs` — অ্যাসিঙ্ক জব তৈরি করে (`202 Accepted`)
- `GET  /api/jobs/{id}` — জব স্ট্যাটাস ও রেজাল্ট
- `GET  /api/jobs/{id}/events` — SSE রিয়েল-টাইম প্রোগ্রেস স্ট্রিম

## Curl উদাহরণ

```bash
curl -X POST http://127.0.0.1:8080/api/swap \
  -F "source=@source.jpg" \
  -F "target=@target.jpg" \
  -F "format=png" \
  -F "color_transfer=reinhard_lab" \
  -F "mask_type=bisenet" \
  -F "restore_face=true" \
  -F "restorer_blend=0.72" \
  --output result.png
```
