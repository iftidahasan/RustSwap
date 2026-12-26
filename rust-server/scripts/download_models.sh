#!/usr/bin/env bash
set -euo pipefail

MODELS_DIR="${1:-./models}"
mkdir -p "$MODELS_DIR"

echo "==> Downloading ONNX models into $MODELS_DIR"

download_if_missing() {
  local name="$1"
  local url="$2"
  local dest="$MODELS_DIR/$name"
  if [ -f "$dest" ]; then
    echo "    [skip] $name already exists"
    return
  fi
  echo "    [fetch] $name"
  curl -L --fail --progress-bar "$url" -o "$dest"
}

# 1. SCRFD Face Detector (det_10g.onnx) — InsightFace buffalo_l
download_if_missing "det_10g.onnx" \
  "https://huggingface.co/public-data/insightface/resolve/main/models/buffalo_l/det_10g.onnx"

# 2. ArcFace Identity Embedder (w600k_r50.onnx) — 512-dim L2-normalized embedding
download_if_missing "w600k_r50.onnx" \
  "https://huggingface.co/public-data/insightface/resolve/main/models/buffalo_l/w600k_r50.onnx"

# 3. InSwapper 128 ONNX (identity-injected swapper)
download_if_missing "inswapper_128.onnx" \
  "https://huggingface.co/ezioruan/inswapper_128.onnx/resolve/main/inswapper_128.onnx"

# 4. GFPGAN v1.4 Face Restorer (512x512 crisp enhancement)
download_if_missing "GFPGANv1.4.onnx" \
  "https://huggingface.co/facefusion/models-3.0.0/resolve/main/gfpgan_1.4.onnx"

# 5. BiSeNet 19-class Face Parsing (occlusion-aware mask: preserves glasses, hair, hands)
download_if_missing "face_parsing.onnx" \
  "https://huggingface.co/facefusion/models-3.0.0/resolve/main/bisenet_resnet_34.onnx"

# 6. Extract the 512x512 emap projection matrix from inswapper_128.onnx (if Python onnx is installed)
if command -v python3 >/dev/null 2>&1 && python3 -c "import onnx, numpy" 2>/dev/null; then
  python3 "$(dirname "$0")/extract_emap.py" "$MODELS_DIR/inswapper_128.onnx" "$MODELS_DIR/emap_512x512.bin"
else
  echo "    [note] Install 'pip install onnx numpy' and run: python3 scripts/extract_emap.py"
fi

echo "==> Done! Copy config.example.toml to config.toml and run: cargo run --release --features cuda"
