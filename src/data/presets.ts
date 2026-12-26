import type { Landmark5, PipelineConfig, SamplePreset } from '../types';

export const LANDMARK_LABELS = [
  'বাম চোখ',
  'ডান চোখ',
  'নাকের ডগা',
  'বাম ঠোঁট',
  'ডান ঠোঁট',
] as const;

export const DEFAULT_LANDMARKS: Landmark5 = [
  { x: 0.41, y: 0.41 },
  { x: 0.59, y: 0.41 },
  { x: 0.50, y: 0.52 },
  { x: 0.43, y: 0.61 },
  { x: 0.57, y: 0.61 },
];

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'src-male',
    label: 'পুরুষ পোর্ট্রেট',
    role: 'source',
    url: '/src/assets/images/sample_source_male_1798314743100.jpg',
    landmarks: [
      { x: 0.405, y: 0.404 },
      { x: 0.585, y: 0.402 },
      { x: 0.495, y: 0.515 },
      { x: 0.425, y: 0.606 },
      { x: 0.572, y: 0.604 },
    ],
  },
  {
    id: 'src-female',
    label: 'নারী পোর্ট্রেট',
    role: 'source',
    url: '/src/assets/images/sample_source_female_1798314745750.jpg',
    landmarks: [
      { x: 0.415, y: 0.418 },
      { x: 0.578, y: 0.416 },
      { x: 0.498, y: 0.512 },
      { x: 0.432, y: 0.601 },
      { x: 0.566, y: 0.598 },
    ],
  },
  {
    id: 'tgt-suit',
    label: 'অফিস ব্লেজার',
    role: 'target',
    url: '/src/assets/images/sample_target_suit_1798314745643.jpg',
    landmarks: [
      { x: 0.440, y: 0.285 },
      { x: 0.525, y: 0.285 },
      { x: 0.482, y: 0.335 },
      { x: 0.448, y: 0.373 },
      { x: 0.518, y: 0.370 },
    ],
  },
  {
    id: 'tgt-outdoor',
    label: 'আউটডোর কোট',
    role: 'target',
    url: '/src/assets/images/sample_target_outdoor_1798314746980.jpg',
    landmarks: [
      { x: 0.492, y: 0.278 },
      { x: 0.528, y: 0.281 },
      { x: 0.508, y: 0.299 },
      { x: 0.491, y: 0.312 },
      { x: 0.523, y: 0.314 },
    ],
  },
];

export const PRESET_CONFIGS: Record<'speed' | 'balanced' | 'studio_max', {
  label: string;
  summary: string;
  config: PipelineConfig;
}> = {
  speed: {
    label: 'দ্রুত প্রসেসিং',
    summary: 'লাইটওয়েট ডিটেক্টর ও একক-পাস সোয়াপ (কম মেমোরি ও দ্রুত রেসপন্স)',
    config: {
      executionProvider: 'cuda',
      detectorModel: 'det_500m.onnx',
      detSize: 640,
      detThresh: 0.55,
      nmsThresh: 0.40,
      swapperModel: 'inswapper_128_fp16.onnx',
      swapPasses: 1,
      restorerModel: '',
      restorerBlend: 0.0,
      codeformerFidelity: 0.70,
      maskType: 'elliptical',
      maskBlur: 12,
      maskErode: 1,
      colorTransfer: 'mean_std_rgb',
      blendOpacity: 0.92,
      jpegQuality: 90,
      maxConcurrentJobs: 4,
    },
  },
  balanced: {
    label: 'সুষম একুরেসি',
    summary: 'SCRFD-10G, GFPGAN v1.4, BiSeNet মাস্ক এবং Reinhard LAB স্কিন-টোন ম্যাচিং',
    config: {
      executionProvider: 'cuda',
      detectorModel: 'det_10g.onnx',
      detSize: 640,
      detThresh: 0.50,
      nmsThresh: 0.40,
      swapperModel: 'inswapper_128.onnx',
      swapPasses: 1,
      restorerModel: 'GFPGANv1.4.onnx',
      restorerBlend: 0.72,
      codeformerFidelity: 0.65,
      maskType: 'bisenet',
      maskBlur: 14,
      maskErode: 2,
      colorTransfer: 'reinhard_lab',
      blendOpacity: 0.94,
      jpegQuality: 94,
      maxConcurrentJobs: 2,
    },
  },
  studio_max: {
    label: 'সর্বোচ্চ স্টুডিও',
    summary: '১০২৪×১০২৪ ডিটেকশন, ডাবল-পাস সোয়াপ ও CodeFormer হাই-ফিডেলিটি রেস্টোরেশন',
    config: {
      executionProvider: 'cuda',
      detectorModel: 'det_10g.onnx',
      detSize: 1024,
      detThresh: 0.45,
      nmsThresh: 0.35,
      swapperModel: 'hyperswap_1a_256.onnx',
      swapPasses: 2,
      restorerModel: 'codeformer.onnx',
      restorerBlend: 0.85,
      codeformerFidelity: 0.62,
      maskType: 'bisenet',
      maskBlur: 18,
      maskErode: 3,
      colorTransfer: 'reinhard_lab',
      blendOpacity: 0.96,
      jpegQuality: 97,
      maxConcurrentJobs: 1,
    },
  },
};

export const MODEL_SPECS = [
  {
    name: 'det_10g.onnx',
    role: 'ডিটেক্টর ও ল্যান্ডমার্ক',
    arch: 'SCRFD-10G (buffalo_l)',
    input: '640×640 / 1024×1024 RGB',
    approxSize: '16.9 MB',
    required: true,
  },
  {
    name: 'w600k_r50.onnx',
    role: 'আইডেন্টিটি এম্বেডার',
    arch: 'ArcFace ResNet-50 (WebFace600K)',
    input: '112×112 RGB → 512-d',
    approxSize: '174 MB',
    required: true,
  },
  {
    name: 'inswapper_128.onnx',
    role: 'ফেস সোয়াপার',
    arch: 'InSwapper 128 + emap projection',
    input: '128×128 RGB + 512-d latent',
    approxSize: '554 MB',
    required: true,
  },
  {
    name: 'GFPGANv1.4.onnx',
    role: 'ফেস রেস্টোরার (ঐচ্ছিক)',
    arch: 'GFPGAN v1.4',
    input: '512×512 RGB',
    approxSize: '340 MB',
    required: false,
  },
  {
    name: 'codeformer.onnx',
    role: 'ফেস রেস্টোরার (ঐচ্ছিক)',
    arch: 'CodeFormer (fidelity weight w)',
    input: '512×512 RGB + scalar w',
    approxSize: '376 MB',
    required: false,
  },
  {
    name: 'face_parsing.onnx',
    role: 'অক্লুশন মাস্ক (ঐচ্ছিক)',
    arch: 'BiSeNet ResNet-34 (19-class)',
    input: '512×512 RGB (ImageNet norm)',
    approxSize: '93 MB',
    required: false,
  },
];

export const EP_MATRIX = [
  { id: 'cuda', label: 'NVIDIA CUDA 12', flag: '--features cuda', notes: 'Linux / Windows NVIDIA RTX GPU — সর্বোচ্চ গতি ও থ্রুপুট' },
  { id: 'tensorrt', label: 'TensorRT', flag: '--features tensorrt', notes: 'NVIDIA FP16 ইঞ্জিন ক্যাশিং — প্রোডাকশন লো-লেটেন্সি' },
  { id: 'coreml', label: 'Apple CoreML', flag: '--features coreml', notes: 'macOS M1–M4 Neural Engine / Metal অ্যাক্সিলারেশন' },
  { id: 'directml', label: 'DirectML', flag: '--features directml', notes: 'Windows AMD / Intel / NVIDIA DirectX 12 GPU' },
  { id: 'cpu', label: 'CPU (AVX2/NEON)', flag: '(ডিফল্ট)', notes: 'যেকোনো সার্ভার বা Docker কন্টেইনারে GPU ছাড়াই চলে' },
];
