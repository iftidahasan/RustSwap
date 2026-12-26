import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Download } from 'lucide-react';
import type { ExecutionProvider, PipelineConfig } from '../types';
import { EP_MATRIX, MODEL_SPECS, PRESET_CONFIGS } from '../data/presets';
import { downloadTextFile, generateConfigToml } from '../utils/configGen';

interface PipelineViewProps {
  config: PipelineConfig;
  onConfigChange: (next: PipelineConfig) => void;
}

const STAGES = [
  {
    num: '01.',
    title: 'SCRFD ফেস ডিটেকশন',
    file: 'detect.rs',
    detail: 'মাল্টি-স্ট্রাইড (8/16/32) অ্যাঙ্কর ডিকোডিং, NMS ও ৫-পয়েন্ট ল্যান্ডমার্ক এক্সট্রাকশন।',
  },
  {
    num: '02.',
    title: 'Umeyama অ্যালাইনমেন্ট',
    file: 'align.rs',
    detail: 'nalgebra SVD দিয়ে রিফ্লেকশন-মুক্ত 2D সিমিলারিটি ম্যাট্রিক্স ও বাইলিয়ার ক্রপ।',
  },
  {
    num: '03.',
    title: 'ArcFace এম্বেডিং',
    file: 'embed.rs',
    detail: '512-dim L2-নরমালাইজড আইডেন্টিটি ভেক্টর এবং emap ম্যাট্রিক্স প্রোজেকশন।',
  },
  {
    num: '04.',
    title: 'ফেস সোয়াপ ইনফারেন্স',
    file: 'swap.rs',
    detail: 'InSwapper 128 বা HyperSwap 256 দিয়ে মাল্টি-পাস (1–3×) আইডেন্টিটি ইনজেকশন।',
  },
  {
    num: '05.',
    title: '512×512 রেস্টোরেশন',
    file: 'restore.rs',
    detail: 'GFPGAN v1.4 অথবা CodeFormer (fidelity weight w) দিয়ে ত্বক ও চোখের শার্পনেস পুনরুদ্ধার।',
  },
  {
    num: '06.',
    title: 'মাস্ক ও কালার ব্লেন্ড',
    file: 'blend.rs',
    detail: 'BiSeNet ১৯-ক্লাস অক্লুশন মাস্ক, Reinhard CIE-LAB স্কিন-টোন ম্যাচ ও সফট কম্পোজিট।',
  },
];

export function PipelineView({ config, onConfigChange }: PipelineViewProps) {
  const [copied, setCopied] = useState(false);
  const configToml = useMemo(() => generateConfigToml(config), [config]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(configToml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="space-y-8">
      {/* 6-Stage Architecture flow */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[#F1F5F9]">৬-ধাপের হাই-একুরেসি পাইপলাইন</h2>
          <p className="mt-1 text-xs text-[#8A94A6]">
            RustSwap-এর প্রতিটি ধাপ সরাসরি rust-server/src/pipeline/ মডিউলে বাস্তবায়িত।
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {STAGES.map((stage, idx) => (
            <div
              key={stage.num}
              className="flex flex-col rounded-lg border border-[#232833] bg-[#13161C] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F1F5F9]">
                  <span className="mr-1.5 font-mono text-xs text-[#E06C3A]">{stage.num}</span>
                  {stage.title}
                </span>
                {idx < STAGES.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-[#525D70] xl:block shrink-0" />
                )}
              </div>
              <p className="mt-2 text-xs leading-5 text-[#94A3B8]">{stage.detail}</p>
              <p className="mt-3 font-mono text-[11px] text-[#6B768A]">
                src/pipeline/{stage.file}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Preset selector */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">একুরেসি প্রিসেট ও config.toml</h2>
            <p className="mt-1 text-xs text-[#8A94A6]">
              নিচের যেকোনো প্রিসেট বা প্যারামিটার পরিবর্তন করলে সাথে সাথে স্টুডিও ও config.toml আপডেট হবে।
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 mb-5">
          {(['speed', 'balanced', 'studio_max'] as const).map((key) => {
            const preset = PRESET_CONFIGS[key];
            const active =
              config.detectorModel === preset.config.detectorModel &&
              config.swapperModel === preset.config.swapperModel &&
              config.restorerModel === preset.config.restorerModel &&
              config.detSize === preset.config.detSize;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onConfigChange(preset.config)}
                className={`rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#E06C3A] bg-[#E06C3A]/10'
                    : 'border-[#232833] bg-[#13161C] hover:border-[#343C4D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#F1F5F9]">{preset.label}</span>
                  <span className="font-mono text-[11px] text-[#8A94A6] tabular-nums">
                    {preset.config.detSize}px
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-5 text-[#94A3B8]">{preset.summary}</p>
              </button>
            );
          })}
        </div>

        {/* Interactive configurator + live TOML */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-[#232833] bg-[#13161C] p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  Execution Provider
                </label>
                <select
                  value={config.executionProvider}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      executionProvider: e.target.value as ExecutionProvider,
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  {EP_MATRIX.map((ep) => (
                    <option key={ep.id} value={ep.id}>
                      {ep.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  ডিটেকশন রেজোলিউশন
                </label>
                <select
                  value={config.detSize}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      detSize: Number(e.target.value) as 640 | 1024,
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  <option value={640}>640 × 640 (সুষম)</option>
                  <option value={1024}>1024 × 1024 (দূরের ছোট মুখের জন্য)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  সোয়াপ মডেল
                </label>
                <select
                  value={config.swapperModel}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      swapperModel: e.target.value as PipelineConfig['swapperModel'],
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  <option value="inswapper_128.onnx">inswapper_128.onnx (FP32)</option>
                  <option value="inswapper_128_fp16.onnx">inswapper_128_fp16.onnx (হালকা)</option>
                  <option value="hyperswap_1a_256.onnx">hyperswap_1a_256.onnx (256px)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  ফেস রেস্টোরার
                </label>
                <select
                  value={config.restorerModel}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      restorerModel: e.target.value as PipelineConfig['restorerModel'],
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  <option value="GFPGANv1.4.onnx">GFPGANv1.4.onnx</option>
                  <option value="codeformer.onnx">codeformer.onnx</option>
                  <option value="">বন্ধ রাখুন</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  মাস্ক টাইপ
                </label>
                <select
                  value={config.maskType}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      maskType: e.target.value as PipelineConfig['maskType'],
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  <option value="bisenet">BiSeNet 19-class (চশমা ও চুল রক্ষা করে)</option>
                  <option value="elliptical">Elliptical Soft Feather</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                  সোয়াপ পাস (Refinement)
                </label>
                <select
                  value={config.swapPasses}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      swapPasses: Number(e.target.value) as 1 | 2 | 3,
                    })
                  }
                  className="w-full rounded-md border border-[#232833] bg-[#0D1015] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#E06C3A] focus:outline-none"
                >
                  <option value={1}>1 পাস (স্বাভাবিক)</option>
                  <option value={2}>2 পাস (শক্তিশালী আইডেন্টিটি)</option>
                  <option value={3}>3 পাস (সর্বোচ্চ মিল)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 border-t border-[#232833]">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#CBD5E1]">Detector Threshold</span>
                  <span className="font-mono tabular-nums text-[#8A94A6]">
                    {config.detThresh.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.9}
                  step={0.05}
                  value={config.detThresh}
                  onChange={(e) =>
                    onConfigChange({ ...config, detThresh: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#CBD5E1]">CodeFormer Fidelity (w)</span>
                  <span className="font-mono tabular-nums text-[#8A94A6]">
                    {config.codeformerFidelity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.codeformerFidelity}
                  onChange={(e) =>
                    onConfigChange({ ...config, codeformerFidelity: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>

          {/* Live TOML output */}
          <div className="flex flex-col overflow-hidden rounded-lg border border-[#232833] bg-[#0D1015]">
            <div className="flex items-center justify-between border-b border-[#232833] bg-[#13161C] px-4 py-2.5">
              <span className="font-mono text-xs font-medium text-[#F1F5F9]">config.toml</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('config.toml', configToml)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#E06C3A] px-2.5 py-1 text-xs font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>সেভ</span>
                </button>
              </div>
            </div>
            <pre className="max-h-[340px] flex-1 overflow-auto p-4 font-mono text-xs leading-6 text-[#D8DEE9]">
              {configToml}
            </pre>
          </div>
        </div>
      </section>

      {/* ONNX Models specification table */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-[#F1F5F9]">প্রয়োজনীয় ONNX মডেলসমূহ</h2>
        <div className="overflow-x-auto rounded-lg border border-[#232833] bg-[#13161C]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#232833] text-[#8A94A6]">
                <th className="px-4 py-3 font-medium">ফাইল নাম</th>
                <th className="px-4 py-3 font-medium">কাজ</th>
                <th className="px-4 py-3 font-medium">আর্কিটেকচার</th>
                <th className="px-4 py-3 font-medium">ইনপুট</th>
                <th className="px-4 py-3 font-medium text-right">সাইজ</th>
                <th className="px-4 py-3 font-medium text-right">ধরণ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232D]">
              {MODEL_SPECS.map((m) => (
                <tr key={m.name} className="hover:bg-[#171B23]">
                  <td className="px-4 py-3 font-mono text-[#F1F5F9]">{m.name}</td>
                  <td className="px-4 py-3 text-[#CBD5E1]">{m.role}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{m.arch}</td>
                  <td className="px-4 py-3 font-mono text-[#94A3B8]">{m.input}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                    {m.approxSize}
                  </td>
                  <td className="px-4 py-3 text-right text-[#94A3B8]">
                    {m.required ? 'আবশ্যক' : 'ঐচ্ছিক'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hardware Execution Providers table */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-[#F1F5F9]">হার্ডওয়্যার অ্যাক্সিলারেশন সাপোর্ট</h2>
        <div className="overflow-x-auto rounded-lg border border-[#232833] bg-[#13161C]">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#232833] text-[#8A94A6]">
                <th className="px-4 py-3 font-medium">প্রোভাইডার</th>
                <th className="px-4 py-3 font-medium">Cargo Feature Flag</th>
                <th className="px-4 py-3 font-medium">উপযুক্ত প্ল্যাটফর্ম</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232D]">
              {EP_MATRIX.map((ep) => (
                <tr key={ep.id} className="hover:bg-[#171B23]">
                  <td className="px-4 py-3 font-medium text-[#F1F5F9]">{ep.label}</td>
                  <td className="px-4 py-3 font-mono text-[#F4A582]">{ep.flag}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{ep.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
