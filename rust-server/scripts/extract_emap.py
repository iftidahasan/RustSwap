#!/usr/bin/env python3
"""
Extracts the 512x512 `emap` projection matrix from `inswapper_128.onnx`
and saves it as raw little-endian float32 bytes for RustSwap (`ArcFaceEmbedder`).
"""
import sys
import numpy as np
import onnx
from onnx import numpy_helper


def main():
    model_path = sys.argv[1] if len(sys.argv) > 1 else "./models/inswapper_128.onnx"
    out_path = sys.argv[2] if len(sys.argv) > 2 else "./models/emap_512x512.bin"

    model = onnx.load(model_path)
    emap = numpy_helper.to_array(model.graph.initializer[-1]).astype(np.float32)
    if emap.shape != (512, 512):
        raise ValueError(f"Expected (512, 512) emap matrix, got {emap.shape}")

    with open(out_path, "wb") as f:
        f.write(emap.tobytes(order="C"))
    print(f"Saved {out_path} ({emap.shape}, {emap.nbytes} bytes)")


if __name__ == "__main__":
    main()
