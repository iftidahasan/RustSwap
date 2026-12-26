import React, { useState } from 'react';
import {
  Download,
  Play,
  RefreshCw,
  Server,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type {
  Landmark5,
  PipelineConfig,
  ServerHealth,
  SwapHistoryItem,
  SwapMetrics,
} from '../types';
import { DEFAULT_LANDMARKS, SAMPLE_PRESETS } from '../data/presets';
import { runLocalAlignmentPreview } from '../utils/canvasSwap';
import { LandmarkPad } from './LandmarkPad';
import { CompareSlider } from './CompareSlider';

interface StudioViewProps {
  serverUrl: string;
  onServerUrlChange: (url: string) => void;
  serverHealth: ServerHealth;
  checkingServer: boolean;
  onCheckServer: () => void;
  config: PipelineConfig;
  onConfigChange: (next: PipelineConfig) => void;
  history: SwapHistoryItem[];
  onAddHistory: (item: SwapHistoryItem) => void;
  onDeleteHistory: (id: string) => void;
  onDownloadZip: () => void;
}

async function urlToBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  return await res.blob();
}

export function StudioView({
  serverUrl,
  onServerUrlChange,
  serverHealth,
  checkingServer,
  onCheckServer,
  config,
  onConfigChange,
  history,
  onAddHistory,
  onDeleteHistory,
  onDownloadZip,
}: StudioViewProps) {
  const initialSource = SAMPLE_PRESETS[0];
  const initialTarget = SAMPLE_PRESETS[2];

  const [sourceUrl, setSourceUrl] = useState(initialSource.url);
  const [sourceLabel, setSourceLabel] = useState(initialSource.label);
  const [sourceLandmarks, setSourceLandmarks] = useState<Landmark5>(initialSource.landmarks);

  const [targetUrl, setTargetUrl] = useState(initialTarget.url);
  const [targetLabel, setTargetLabel] = useState(initialTarget.label);
  const [targetLandmarks, setTargetLandmarks] = useState<Landmark5>(initialTarget.landmarks);

  const [showLandmarks, setShowLandmarks] = useState(true);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<SwapMetrics | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [maskExpand, setMaskExpand] = useState(1.02);
  const [swapAllFaces, setSwapAllFaces] = useState(false);
  const [targetFaceIndex, setTargetFaceIndex] = useState(0);

  const handleUpload = (role: 'source' | 'target', file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      if (role === 'source') {
        setSourceUrl(reader.result);
        setSourceLabel(file.name);
        setSourceLandmarks(DEFAULT_LANDMARKS);
      } else {
        setTargetUrl(reader.result);
        setTargetLabel(file.name);
        setTargetLandmarks(DEFAULT_LANDMARKS);
      }
      setResultUrl(null);
      setMetrics(null);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleRunSwap = async () => {
    setIsProcessing(true);
    setErrorMsg(null);

    try {
      // If connected to a live local RustSwap server with loaded ONNX weights, call it directly!
      if (serverHealth.connected && serverHealth.engineLoaded) {
        const cleanUrl = serverUrl.replace(/\/+$/, '');
        const [srcBlob, tgtBlob] = await Promise.all([
          urlToBlob(sourceUrl),
          urlToBlob(targetUrl),
        ]);

        const form = new FormData();
        form.append('source', srcBlob, 'source.jpg');
        form.append('target', tgtBlob, 'target.jpg');
        form.append('format', 'png');
        form.append('response', 'json');
        form.append('det_thresh', String(config.detThresh));
        form.append('swap_passes', String(config.swapPasses));
        form.append('color_transfer', config.colorTransfer);
        form.append('mask_type', config.maskType);
        form.append('mask_blur', String(config.maskBlur));
        form.append('restore_face', config.restorerModel ? 'true' : 'false');
        form.append('restorer_blend', String(config.restorerBlend));
        form.append('codeformer_fidelity', String(config.codeformerFidelity));
        form.append('swap_all_faces', swapAllFaces ? 'true' : 'false');
        form.append('target_face_index', String(targetFaceIndex));

        const res = await fetch(`${cleanUrl}/api/swap`, { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Rust সার্ভার ত্রুটি (${res.status})`);
        }

        const nextMetrics: SwapMetrics = {
          mode: 'rust_server',
          elapsedMs: data.report?.elapsed_ms ?? 0,
          width: 0,
          height: 0,
          swappedCount: data.report?.swapped_count,
          maskUsed: data.report?.mask_used,
        };
        setResultUrl(data.image);
        setMetrics(nextMetrics);
        onAddHistory({
          id: `${Date.now()}`,
          createdAt: Date.now(),
          sourceLabel,
          targetLabel,
          resultUrl: data.image,
          targetUrl,
          metrics: nextMetrics,
        });
      } else {
        // Real client-side Umeyama 2D similarity warp + Reinhard CIE-LAB color transfer + smooth feather blend
        const out = await runLocalAlignmentPreview({
          sourceUrl,
          targetUrl,
          sourceLandmarks,
          targetLandmarks,
          colorTransfer: config.colorTransfer,
          maskFeather: config.maskBlur,
          blendOpacity: config.blendOpacity,
          maskExpand,
        });
        setResultUrl(out.resultUrl);
        setMetrics(out.metrics);
        onAddHistory({
          id: `${Date.now()}`,
          createdAt: Date.now(),
          sourceLabel,
          targetLabel,
          resultUrl: out.resultUrl,
          targetUrl,
          metrics: out.metrics,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'প্রসেসিং ব্যর্থ হয়েছে');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadResult = (url = resultUrl) => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `rustswap-output-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-6">
      {/* Honest mode & self-hosted Rust server connection bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#232833] bg-[#13161C] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Server className="mt-0.5 h-4 w-4 text-[#E06C3A] shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-[#F1F5F9]">
              <span>
                {serverHealth.connected && serverHealth.engineLoaded
                  ? 'লাইভ Rust ONNX সার্ভার সংযুক্ত'
                  : serverHealth.connected
                    ? 'Rust সার্ভার চালু (ONNX মডেল লোড হয়নি)'
                    : 'ব্রাউজার অ্যালাইনমেন্ট প্রিভিউ মোড'}
              </span>
              {serverHealth.connected && serverHealth.executionProvider && (
                <span className="text-xs font-normal text-[#8A94A6] font-mono">
                  · {serverHealth.executionProvider.toUpperCase()}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#8A94A6]">
              {serverHealth.connected && serverHealth.engineLoaded
                ? 'এখন প্রতিটি সোয়াপ সরাসরি আপনার নিজস্ব Rust (SCRFD + ArcFace + InSwapper + GFPGAN) সার্ভারে চলবে।'
                : 'ব্রাউজারে এখনই Umeyama 5-pt অ্যালাইনমেন্ট ও Reinhard LAB কালার-ম্যাচ প্রিভিউ চলে; পূর্ণ নিউরাল ফেস সোয়াপের জন্য নিচে Rust সার্ভার ডাউনলোড করে কানেক্ট করুন।'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            type="url"
            value={serverUrl}
            onChange={(e) => onServerUrlChange(e.target.value)}
            placeholder="http://127.0.0.1:8080"
            aria-label="Rust সার্ভার URL"
            className="w-52 rounded-md border border-[#232833] bg-[#0D1015] px-3 py-1.5 font-mono text-xs text-[#E2E8F0] placeholder-[#525D70] focus:border-[#E06C3A] focus:outline-none"
          />
          <button
            type="button"
            onClick={onCheckServer}
            disabled={checkingServer}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1C212B] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#252C3A] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingServer ? 'animate-spin' : ''}`} />
            <span>কানেক্ট টেস্ট</span>
          </button>
        </div>
      </div>

      {/* Main dual-column upload & landmark alignment pads */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <LandmarkPad
          title="সোর্স মুখ (Source Face)"
          role="source"
          imageUrl={sourceUrl}
          imageLabel={sourceLabel}
          landmarks={sourceLandmarks}
          showLandmarks={showLandmarks}
          presets={SAMPLE_PRESETS}
          onToggleLandmarks={() => setShowLandmarks((v) => !v)}
          onResetLandmarks={() => {
            const found = SAMPLE_PRESETS.find((p) => p.url === sourceUrl);
            setSourceLandmarks(found ? found.landmarks : DEFAULT_LANDMARKS);
          }}
          onLandmarksChange={setSourceLandmarks}
          onSelectPreset={(preset) => {
            setSourceUrl(preset.url);
            setSourceLabel(preset.label);
            setSourceLandmarks(preset.landmarks);
            setResultUrl(null);
            setMetrics(null);
          }}
          onUploadFile={(file) => handleUpload('source', file)}
        />

        <LandmarkPad
          title="টার্গেট ছবি (Target Image)"
          role="target"
          imageUrl={targetUrl}
          imageLabel={targetLabel}
          landmarks={targetLandmarks}
          showLandmarks={showLandmarks}
          presets={SAMPLE_PRESETS}
          onToggleLandmarks={() => setShowLandmarks((v) => !v)}
          onResetLandmarks={() => {
            const found = SAMPLE_PRESETS.find((p) => p.url === targetUrl);
            setTargetLandmarks(found ? found.landmarks : DEFAULT_LANDMARKS);
          }}
          onLandmarksChange={setTargetLandmarks}
          onSelectPreset={(preset) => {
            setTargetUrl(preset.url);
            setTargetLabel(preset.label);
            setTargetLandmarks(preset.landmarks);
            setResultUrl(null);
            setMetrics(null);
          }}
          onUploadFile={(file) => handleUpload('target', file)}
        />
      </div>

      {/* Parameters + action bar */}
      <div className="rounded-lg border border-[#232833] bg-[#13161C] p-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {/* Color matching */}
          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-2">
              কালার ম্যাচিং
            </label>
            <select
              value={config.colorTransfer}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  colorTransfer: e.target.value as PipelineConfig['colorTransfer'],
                })
              }
              className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
            >
              <option value="reinhard_lab">Reinhard CIE-LAB (সর্বোত্তম)</option>
              <option value="mean_std_rgb">Mean/Std RGB</option>
              <option value="none">বন্ধ রাখুন</option>
            </select>
          </div>

          {/* Mask blur / feather */}
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label className="font-medium text-[#CBD5E1]">মাস্ক ফেদারিং</label>
              <span className="font-mono tabular-nums text-[#8A94A6]">{config.maskBlur}px</span>
            </div>
            <input
              type="range"
              min={2}
              max={36}
              value={config.maskBlur}
              onChange={(e) =>
                onConfigChange({ ...config, maskBlur: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
          </div>

          {/* Blend opacity */}
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label className="font-medium text-[#CBD5E1]">ব্লেন্ড অপাসিটি</label>
              <span className="font-mono tabular-nums text-[#8A94A6]">
                {Math.round(config.blendOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.01}
              value={config.blendOpacity}
              onChange={(e) =>
                onConfigChange({ ...config, blendOpacity: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
          </div>

          {/* Mask scale (browser) or restorer blend (server) */}
          {serverHealth.connected && serverHealth.engineLoaded ? (
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label className="font-medium text-[#CBD5E1]">রেস্টোরার ব্লেন্ড</label>
                <span className="font-mono tabular-nums text-[#8A94A6]">
                  {Math.round(config.restorerBlend * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={config.restorerBlend}
                onChange={(e) =>
                  onConfigChange({ ...config, restorerBlend: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label className="font-medium text-[#CBD5E1]">মাস্ক এরিয়া</label>
                <span className="font-mono tabular-nums text-[#8A94A6]">
                  {maskExpand.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.3}
                step={0.02}
                value={maskExpand}
                onChange={(e) => setMaskExpand(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>
          )}
        </div>

        {/* Bottom row of controls + Primary CTA */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#232833] pt-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={swapAllFaces}
                onChange={(e) => setSwapAllFaces(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#333C4D] bg-[#0D1015] accent-[#E06C3A]"
              />
              <span>সবগুলো মুখ সোয়াপ (Rust সার্ভার)</span>
            </label>
            {!swapAllFaces && (
              <div className="inline-flex items-center gap-2">
                <span>টার্গেট ইনডেক্স:</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={targetFaceIndex}
                  onChange={(e) => setTargetFaceIndex(Math.max(0, Number(e.target.value)))}
                  className="w-14 rounded border border-[#232833] bg-[#0D1015] px-2 py-1 font-mono text-xs text-[#E2E8F0] tabular-nums"
                />
              </div>
            )}
            <span className="inline-flex items-center gap-1.5 text-[#8A94A6]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>পিনগুলো টেনে চোখ, নাক ও ঠোঁটের পজিশন ঠিক করুন</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onDownloadZip}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2B3240] bg-[#1A1F29] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Rust সার্ভার ZIP</span>
            </button>
            <button
              type="button"
              onClick={handleRunSwap}
              disabled={isProcessing}
              className="inline-flex items-center gap-2 rounded-md bg-[#E06C3A] px-5 py-2 text-sm font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {isProcessing
                  ? 'প্রসেস হচ্ছে...'
                  : serverHealth.connected && serverHealth.engineLoaded
                    ? 'Rust সার্ভারে সোয়াপ করুন'
                    : 'অ্যালাইনমেন্ট ও ব্লেন্ড চালান'}
              </span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {metrics && !errorMsg && (
          <div className="mt-4 flex items-center gap-2 text-xs text-[#A3E635]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="text-[#CBD5E1]">
              {metrics.mode === 'rust_server'
                ? `Rust ONNX সার্ভারে ${metrics.swappedCount ?? 1}টি মুখ ${metrics.elapsedMs}ms-এ সোয়াপ সম্পন্ন হয়েছে।`
                : `Umeyama অ্যালাইনমেন্ট ও কালার-ম্যাচ প্রিভিউ ${metrics.elapsedMs}ms-এ সম্পন্ন (স্কেল ${metrics.scaleRatio}×, রোটেশন ${metrics.rotationDeg}°)।`}
            </span>
          </div>
        )}
      </div>

      {/* Comparison result viewer */}
      <CompareSlider
        beforeUrl={targetUrl}
        afterUrl={resultUrl}
        metrics={metrics}
        isProcessing={isProcessing}
        onDownload={() => handleDownloadResult()}
      />

      {/* Local history filmstrip */}
      {history.length > 0 && (
        <div className="rounded-lg border border-[#232833] bg-[#13161C] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#F1F5F9]">সাম্প্রতিক ইতিহাস</h3>
            <span className="text-xs text-[#8A94A6] tabular-nums">{history.length}টি আউটপুট</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {history.map((item) => (
              <div
                key={item.id}
                className="group relative overflow-hidden rounded-md border border-[#232833] bg-[#0D1015]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setResultUrl(item.resultUrl);
                    setTargetUrl(item.targetUrl);
                    setMetrics(item.metrics);
                  }}
                  className="block w-full text-left cursor-pointer"
                >
                  <img
                    src={item.resultUrl}
                    alt={`${item.sourceLabel} → ${item.targetLabel}`}
                    className="h-28 w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <div className="px-2.5 py-2">
                    <p className="truncate text-xs font-medium text-[#E2E8F0]">
                      {item.sourceLabel} → {item.targetLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#8A94A6] tabular-nums">
                      {item.metrics.mode === 'rust_server' ? 'Rust ONNX' : 'প্রিভিউ'} · {item.metrics.elapsedMs}ms
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHistory(item.id)}
                  title="মুছে ফেলুন"
                  className="absolute right-1.5 top-1.5 rounded bg-[#0B0D11]/85 p-1 text-[#94A3B8] opacity-0 group-hover:opacity-100 hover:text-red-300 transition-opacity cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
