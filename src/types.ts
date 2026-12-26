export type TabId = 'studio' | 'code' | 'pipeline' | 'api' | 'github';

export interface Point2D {
  x: number; // normalized 0..1 relative to image natural dimensions
  y: number;
}

/** [leftEye, rightEye, noseTip, leftMouth, rightMouth] */
export type Landmark5 = [Point2D, Point2D, Point2D, Point2D, Point2D];

export type ExecutionProvider = 'cuda' | 'tensorrt' | 'coreml' | 'directml' | 'cpu';
export type ColorTransferMode = 'reinhard_lab' | 'mean_std_rgb' | 'none';
export type MaskType = 'bisenet' | 'elliptical';

export interface PipelineConfig {
  executionProvider: ExecutionProvider;
  detectorModel: 'det_10g.onnx' | 'det_500m.onnx';
  detSize: 640 | 1024;
  detThresh: number;
  nmsThresh: number;
  swapperModel: 'inswapper_128.onnx' | 'inswapper_128_fp16.onnx' | 'hyperswap_1a_256.onnx';
  swapPasses: 1 | 2 | 3;
  restorerModel: 'GFPGANv1.4.onnx' | 'codeformer.onnx' | '';
  restorerBlend: number;
  codeformerFidelity: number;
  maskType: MaskType;
  maskBlur: number;
  maskErode: number;
  colorTransfer: ColorTransferMode;
  blendOpacity: number;
  jpegQuality: number;
  maxConcurrentJobs: number;
}

export interface SamplePreset {
  id: string;
  label: string;
  role: 'source' | 'target';
  url: string;
  landmarks: Landmark5;
}

export interface RustFileEntry {
  path: string;
  language: string;
  size: number;
  content: string;
}

export interface SwapMetrics {
  mode: 'rust_server' | 'browser_preview';
  elapsedMs: number;
  rotationDeg?: number;
  scaleRatio?: number;
  width: number;
  height: number;
  swappedCount?: number;
  maskUsed?: string;
}

export interface SwapHistoryItem {
  id: string;
  createdAt: number;
  sourceLabel: string;
  targetLabel: string;
  resultUrl: string;
  targetUrl: string;
  metrics: SwapMetrics;
}

export interface ServerHealth {
  connected: boolean;
  engineLoaded: boolean;
  executionProvider?: string;
  version?: string;
  loadError?: string | null;
  checkedAt?: number;
}
