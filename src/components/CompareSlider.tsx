import React, { useRef, useState } from 'react';
import { Columns2, Download, SlidersHorizontal, ZoomIn } from 'lucide-react';
import type { SwapMetrics } from '../types';

interface CompareSliderProps {
  beforeUrl: string;
  afterUrl: string | null;
  metrics: SwapMetrics | null;
  isProcessing: boolean;
  onDownload: () => void;
}

export function CompareSlider({
  beforeUrl,
  afterUrl,
  metrics,
  isProcessing,
  onDownload,
}: CompareSliderProps) {
  const [split, setSplit] = useState(50);
  const [viewMode, setViewMode] = useState<'slider' | 'side'>('slider');
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(Math.min(98, Math.max(2, pct)));
  };

  return (
    <div className="flex flex-col rounded-lg border border-[#232833] bg-[#13161C]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232833] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <h3 className="text-sm font-semibold text-[#F1F5F9] whitespace-nowrap">ফলাফল তুলনা</h3>
          {metrics && (
            <span className="text-xs text-[#8A94A6] tabular-nums truncate">
              {metrics.mode === 'rust_server' ? 'Rust ONNX' : 'লোকাল প্রিভিউ'}
              {' · '}
              {metrics.elapsedMs} ms
              {' · '}
              {metrics.width}×{metrics.height}
              {metrics.rotationDeg !== undefined ? ` · রোটেশন ${metrics.rotationDeg}°` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded-md bg-[#0D1015] p-0.5 border border-[#232833]">
            <button
              type="button"
              onClick={() => setViewMode('slider')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'slider' ? 'bg-[#1F2530] text-[#F1F5F9]' : 'text-[#8A94A6] hover:text-[#E2E8F0]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>স্লাইডার</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('side')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'side' ? 'bg-[#1F2530] text-[#F1F5F9]' : 'text-[#8A94A6] hover:text-[#E2E8F0]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>পাশাপাশি</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
            className="inline-flex items-center gap-1 rounded-md border border-[#232833] bg-[#0D1015] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:bg-[#1C212B] tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span>{zoom}×</span>
          </button>

          <button
            type="button"
            disabled={!afterUrl}
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E06C3A] px-3 py-1.5 text-xs font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>PNG সেভ</span>
          </button>
        </div>
      </div>

      {/* Stage */}
      <div className="relative h-[440px] w-full overflow-hidden bg-[#0D1015]">
        {!afterUrl ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <img
              src={beforeUrl}
              alt="টার্গেট প্রিভিউ"
              referrerPolicy="no-referrer"
              className="mb-4 h-48 w-auto rounded-md object-contain opacity-65"
            />
            <p className="text-sm font-medium text-[#CBD5E1]">
              তুলনা দেখতে &ldquo;ফেস সোয়াপ চালান&rdquo; বাটনে ক্লিক করুন
            </p>
            <p className="mt-1 max-w-md text-xs text-[#8A94A6]">
              লোকাল Rust সার্ভার যুক্ত না থাকলেও ব্রাউজারেই Umeyama অ্যালাইনমেন্ট ও Reinhard LAB কালার-ম্যাচ প্রিভিউ দেখতে পারবেন।
            </p>
          </div>
        ) : viewMode === 'side' ? (
          <div className="grid h-full grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#232833]">
            <div className="relative flex items-center justify-center overflow-hidden">
              <img
                src={beforeUrl}
                alt="আগের ছবি"
                referrerPolicy="no-referrer"
                style={{ transform: `scale(${zoom})` }}
                className="h-full w-full object-contain transition-transform duration-200"
              />
              <span className="absolute bottom-3 left-3 rounded bg-[#0B0D11]/85 px-2 py-0.5 text-xs text-[#E2E8F0]">
                মূল ছবি
              </span>
            </div>
            <div className="relative flex items-center justify-center overflow-hidden">
              <img
                src={afterUrl}
                alt="ফলাফল ছবি"
                referrerPolicy="no-referrer"
                style={{ transform: `scale(${zoom})` }}
                className="h-full w-full object-contain transition-transform duration-200"
              />
              <span className="absolute bottom-3 right-3 rounded bg-[#0B0D11]/85 px-2 py-0.5 text-xs text-[#F4A582]">
                ফলাফল
              </span>
            </div>
          </div>
        ) : (
          <div
            ref={containerRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              updateFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              updateFromClientX(e.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
            className="relative h-full w-full select-none touch-none cursor-ew-resize"
          >
            {/* After image (full) */}
            <img
              src={afterUrl}
              alt="ফলাফল ছবি"
              referrerPolicy="no-referrer"
              draggable={false}
              style={{ transform: `scale(${zoom})` }}
              className="absolute inset-0 h-full w-full object-contain transition-transform duration-200"
            />
            {/* Before image (clipped) */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <img
                src={beforeUrl}
                alt="মূল ছবি"
                referrerPolicy="no-referrer"
                draggable={false}
                style={{ transform: `scale(${zoom})` }}
                className="h-full w-full object-contain transition-transform duration-200"
              />
            </div>

            {/* Handle line */}
            <div
              className="absolute inset-y-0 w-px bg-[#F1F5F9]/85 pointer-events-none"
              style={{ left: `${split}%` }}
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[#232833] bg-[#0B0D11]/90 text-[#F1F5F9] shadow-lg">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
            </div>

            <span className="absolute bottom-3 left-3 rounded bg-[#0B0D11]/85 px-2 py-0.5 text-xs text-[#E2E8F0] pointer-events-none">
              মূল ছবি
            </span>
            <span className="absolute bottom-3 right-3 rounded bg-[#0B0D11]/85 px-2 py-0.5 text-xs text-[#F4A582] pointer-events-none">
              ফলাফল
            </span>
          </div>
        )}

        {isProcessing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0D11]/75 backdrop-blur-xs">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#232833] border-t-[#E06C3A]" />
            <p className="mt-3 text-sm font-medium text-[#F1F5F9]">প্রসেসিং চলছে...</p>
          </div>
        )}
      </div>
    </div>
  );
}
