import type { PipelineConfig } from '../types';

export function generateConfigToml(cfg: PipelineConfig): string {
  return `# RustSwap Server Configuration (generated from Studio)
[server]
host = "0.0.0.0"
port = 8080
max_upload_mb = 25
max_concurrent_jobs = ${cfg.maxConcurrentJobs}
cors_allow_origin = "*"
static_dir = "./public"

[runtime]
execution_provider = "${cfg.executionProvider}"
device_id = 0
intra_threads = 4
inter_threads = 2

[models]
models_dir = "./models"
detector = "${cfg.detectorModel}"
recognizer = "w600k_r50.onnx"
swapper = "${cfg.swapperModel}"
restorer = "${cfg.restorerModel}"
parser = "${cfg.maskType === 'bisenet' ? 'face_parsing.onnx' : ''}"
emap_path = "./models/emap_512x512.bin"

[pipeline]
det_size = ${cfg.detSize}
det_thresh = ${cfg.detThresh.toFixed(2)}
nms_thresh = ${cfg.nmsThresh.toFixed(2)}
swap_passes = ${cfg.swapPasses}
color_transfer = "${cfg.colorTransfer}"
mask_type = "${cfg.maskType}"
mask_blur = ${cfg.maskBlur}
mask_erode = ${cfg.maskErode}
restorer_blend = ${cfg.restorerBlend.toFixed(2)}
codeformer_fidelity = ${cfg.codeformerFidelity.toFixed(2)}
jpeg_quality = ${cfg.jpegQuality}
`;
}

export function generateCurlSnippet(serverUrl: string, cfg: PipelineConfig): string {
  const cleanUrl = serverUrl.replace(/\/+$/, '');
  return `curl -X POST "${cleanUrl}/api/swap" \\
  -F "source=@source.jpg" \\
  -F "target=@target.jpg" \\
  -F "format=png" \\
  -F "det_thresh=${cfg.detThresh.toFixed(2)}" \\
  -F "swap_passes=${cfg.swapPasses}" \\
  -F "color_transfer=${cfg.colorTransfer}" \\
  -F "mask_type=${cfg.maskType}" \\
  -F "mask_blur=${cfg.maskBlur}" \\
  -F "restore_face=${cfg.restorerModel ? 'true' : 'false'}" \\
  -F "restorer_blend=${cfg.restorerBlend.toFixed(2)}" \\
  -F "codeformer_fidelity=${cfg.codeformerFidelity.toFixed(2)}" \\
  --output result.png`;
}

export function generateFetchSnippet(serverUrl: string, cfg: PipelineConfig): string {
  const cleanUrl = serverUrl.replace(/\/+$/, '');
  return `const form = new FormData();
form.append("source", sourceFile);
form.append("target", targetFile);
form.append("response", "json");
form.append("color_transfer", "${cfg.colorTransfer}");
form.append("mask_type", "${cfg.maskType}");
form.append("mask_blur", "${cfg.maskBlur}");
form.append("swap_passes", "${cfg.swapPasses}");
form.append("restore_face", "${cfg.restorerModel ? 'true' : 'false'}");
form.append("restorer_blend", "${cfg.restorerBlend.toFixed(2)}");

const res = await fetch("${cleanUrl}/api/swap", { method: "POST", body: form });
const data = await res.json();
console.log(data.report.elapsed_ms, data.image);`;
}

export function generatePythonSnippet(serverUrl: string, cfg: PipelineConfig): string {
  const cleanUrl = serverUrl.replace(/\/+$/, '');
  return `import requests

with open("source.jpg", "rb") as s, open("target.jpg", "rb") as t:
    resp = requests.post(
        "${cleanUrl}/api/swap",
        files={"source": s, "target": t},
        data={
            "format": "png",
            "color_transfer": "${cfg.colorTransfer}",
            "mask_type": "${cfg.maskType}",
            "mask_blur": "${cfg.maskBlur}",
            "swap_passes": "${cfg.swapPasses}",
            "restore_face": "${cfg.restorerModel ? 'true' : 'false'}",
            "restorer_blend": "${cfg.restorerBlend.toFixed(2)}",
        },
        timeout=120,
    )
resp.raise_for_status()
with open("result.png", "wb") as out:
    out.write(resp.content)`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
