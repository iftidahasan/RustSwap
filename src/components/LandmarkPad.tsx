import React, { useEffect, useRef, useState } from 'react';
import { Upload, Crosshair, RotateCcw } from 'lucide-react';
import type { Landmark5, SamplePreset } from '../types';
import { LANDMARK_LABELS } from '../data/presets';

interface LandmarkPadProps {
  title: string;
  role: 'source' | 'target';
  imageUrl: string;
  imageLabel: string;
  landmarks: Landmark5;
  showLandmarks: boolean;
  presets: SamplePreset[];
  onToggleLandmarks: () => void;
  onResetLandmarks: () => void;
  onLandmarksChange: (next: Landmark5) => void;
  onSelectPreset: (preset: SamplePreset) => void;
  onUploadFile: (file: File) => void;
}

export function LandmarkPad({
  title,
  role,
  imageUrl,
  imageLabel,
  landmarks,
  showLandmarks,
  presets,
  onToggleLandmarks,
  onResetLandmarks,
  onLandmarksChange,
  onSelectPreset,
  onUploadFile,
}: LandmarkPadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ w: 1, h: 1 });
  const [boxRect, setBoxRect] = useState({ left: 0, top: 0, width: 1, height: 1 });

  // Measure the actual rendered image rect inside object-contain frame so 0..1 pins align exactly.
  const measureContainedImage = () => {
    const frame = frameRef.current;
    const img = imgRef.current;
    if (!frame || !img || !img.naturalWidth || !img.naturalHeight) return;
    const fw = frame.clientWidth;
    const fh = frame.clientHeight;
    const natRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = fw / fh;
    let width = fw;
    let height = fh;
    let left = 0;
    let top = 0;
    if (natRatio > boxRatio) {
      height = fw / natRatio;
      top = (fh - height) / 2;
    } else {
      width = fh * natRatio;
      left = (fw - width) / 2;
    }
    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    setBoxRect({ left, top, width, height });
  };

  useEffect(() => {
    measureContainedImage();
    const ro = new ResizeObserver(measureContainedImage);
    if (frameRef.current) ro.observe(frameRef.current);
    return () => ro.disconnect();
  }, [imageUrl]);

  const updatePointFromClient = (idx: number, clientX: number, clientY: number) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const x = (clientX - rect.left - boxRect.left) / boxRect.width;
    const y = (clientY - rect.top - boxRect.top) / boxRect.height;
    const next = landmarks.map((p, i) =>
      i === idx
        ? { x: Math.min(0.98, Math.max(0.02, x)), y: Math.min(0.98, Math.max(0.02, y)) }
        : p,
    ) as Landmark5;
    onLandmarksChange(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingIdx === null) return;
    e.preventDefault();
    updatePointFromClient(draggingIdx, e.clientX, e.clientY);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onUploadFile(file);
    }
  };

  return (
    <div className="flex flex-col rounded-lg border border-[#232833] bg-[#13161C]">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 border-b border-[#232833] px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#F1F5F9] truncate">{title}</h3>
          <p className="text-xs text-[#8A94A6] truncate mt-0.5 tabular-nums">
            {imageLabel} · {naturalSize.w}×{naturalSize.h}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleLandmarks}
            title="৫-পয়েন্ট ল্যান্ডমার্ক দেখান/লুকান"
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showLandmarks
                ? 'bg-[#E06C3A]/15 text-[#F4A582]'
                : 'text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>পিন</span>
          </button>
          <button
            type="button"
            onClick={onResetLandmarks}
            title="ল্যান্ডমার্ক রিসেট করুন"
            className="inline-flex items-center justify-center rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1C212B] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#252C3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>আপলোড</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Image + interactive landmark canvas */}
      <div
        ref={frameRef}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDraggingIdx(null)}
        onPointerCancel={() => setDraggingIdx(null)}
        className={`relative h-[320px] w-full select-none overflow-hidden bg-[#0D1015] touch-none transition-colors ${
          dragOver ? 'ring-2 ring-inset ring-[#E06C3A]' : ''
        }`}
      >
        <img
          ref={imgRef}
          src={imageUrl}
          alt={title}
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={measureContainedImage}
          className="h-full w-full object-contain pointer-events-none"
        />

        {showLandmarks && boxRect.width > 10 && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: boxRect.left,
              top: boxRect.top,
              width: boxRect.width,
              height: boxRect.height,
            }}
          >
            {/* Subtle connecting geometry lines */}
            <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
              <line
                x1={`${landmarks[0].x * 100}%`}
                y1={`${landmarks[0].y * 100}%`}
                x2={`${landmarks[1].x * 100}%`}
                y2={`${landmarks[1].y * 100}%`}
                stroke="#E06C3A"
                strokeOpacity="0.6"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
              <line
                x1={`${landmarks[3].x * 100}%`}
                y1={`${landmarks[3].y * 100}%`}
                x2={`${landmarks[4].x * 100}%`}
                y2={`${landmarks[4].y * 100}%`}
                stroke="#E06C3A"
                strokeOpacity="0.6"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
              <line
                x1={`${((landmarks[0].x + landmarks[1].x) / 2) * 100}%`}
                y1={`${((landmarks[0].y + landmarks[1].y) / 2) * 100}%`}
                x2={`${landmarks[2].x * 100}%`}
                y2={`${landmarks[2].y * 100}%`}
                stroke="#E06C3A"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
            </svg>

            {landmarks.map((pt, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`${title} — ${LANDMARK_LABELS[idx]}`}
                title={`${LANDMARK_LABELS[idx]} (টেনে সরান)`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                  setDraggingIdx(idx);
                }}
                style={{
                  left: `${pt.x * 100}%`,
                  top: `${pt.y * 100}%`,
                }}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-[#0B0D11] bg-[#E06C3A] shadow cursor-grab active:cursor-grabbing hover:scale-125 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4A582]"
              />
            ))}
          </div>
        )}

        {dragOver && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D11]/80 text-sm font-medium text-[#F1F5F9]">
            ছবি এখানে ছাড়ুন
          </div>
        )}
      </div>

      {/* Preset strip */}
      <div className="flex items-center justify-between gap-2 border-t border-[#232833] px-4 py-2.5">
        <span className="text-xs text-[#8A94A6] whitespace-nowrap shrink-0">স্যাম্পল:</span>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {presets
            .filter((p) => p.role === role)
            .map((preset) => {
              const active = preset.url === imageUrl;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#232833] text-[#F1F5F9] font-medium'
                      : 'text-[#94A3B8] hover:bg-[#1B2029] hover:text-[#E2E8F0]'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="h-4 w-4 rounded-sm object-cover"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
}
