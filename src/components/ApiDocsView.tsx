import React, { useMemo, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import type { PipelineConfig } from '../types';
import {
  generateCurlSnippet,
  generateFetchSnippet,
  generatePythonSnippet,
} from '../utils/configGen';

interface ApiDocsViewProps {
  serverUrl: string;
  config: PipelineConfig;
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/health', desc: 'সার্ভারের অবস্থা, execution provider ও ইঞ্জিন লোড স্ট্যাটাস' },
  { method: 'GET', path: '/api/models', desc: 'লোড হওয়া ONNX মডেল ও ডিফল্ট পাইপলাইন সেটিংস' },
  { method: 'POST', path: '/api/detect', desc: 'ইমেজ থেকে মুখের বাউন্ডিং বক্স ও ৫-পয়েন্ট ল্যান্ডমার্ক JSON' },
  { method: 'POST', path: '/api/swap', desc: 'multipart/form-data দিয়ে সিঙ্ক্রোনাস হাই-একুরেসি ফেস সোয়াপ' },
  { method: 'POST', path: '/api/jobs', desc: 'বড়/ব্যাচ ছবির জন্য অ্যাসিঙ্ক জব তৈরি (202 Accepted)' },
  { method: 'GET', path: '/api/jobs/{id}', desc: 'জব স্ট্যাটাস, রিপোর্ট ও ফলাফল JSON' },
  { method: 'GET', path: '/api/jobs/{id}/events', desc: 'SSE রিয়েল-টাইম জব প্রোগ্রেস স্ট্রিম' },
];

export function ApiDocsView({ serverUrl, config }: ApiDocsViewProps) {
  const [lang, setLang] = useState<'curl' | 'js' | 'py'>('curl');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const snippet = useMemo(() => {
    if (lang === 'js') return generateFetchSnippet(serverUrl, config);
    if (lang === 'py') return generatePythonSnippet(serverUrl, config);
    return generateCurlSnippet(serverUrl, config);
  }, [lang, serverUrl, config]);

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const deploySteps = [
    {
      id: 'step-1',
      title: '১. ZIP আনজিপ করে কনফিগ প্রস্তুত করুন',
      code: 'unzip rustswap-server.zip\ncd rustswap-server\ncp config.example.toml config.toml',
    },
    {
      id: 'step-2',
      title: '২. ONNX মডেল ও emap ম্যাট্রিক্স ডাউনলোড করুন',
      code: 'chmod +x scripts/download_models.sh\n./scripts/download_models.sh ./models',
    },
    {
      id: 'step-3',
      title: '৩. সার্ভার কম্পাইল ও চালু করুন',
      code: '# NVIDIA CUDA GPU সহ:\ncargo run --release --features cuda\n\n# অথবা CPU মোডে:\ncargo run --release',
    },
    {
      id: 'step-4',
      title: '৪. অথবা Docker Compose দিয়ে চালু করুন',
      code: '# GPU:\ndocker compose up --build\n\n# CPU:\ndocker compose --profile cpu up --build',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Deployment steps */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[#F1F5F9]">নিজের মেশিনে বা GPU সার্ভারে চালু করুন</h2>
          <p className="mt-1 text-xs text-[#8A94A6]">
            সার্ভার চালু হলে এই স্টুডিওর URL বারে <span className="font-mono text-[#CBD5E1]">http://127.0.0.1:8080</span> দিয়ে সরাসরি সংযুক্ত করতে পারবেন।
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {deploySteps.map((step) => (
            <div
              key={step.id}
              className="flex flex-col overflow-hidden rounded-lg border border-[#232833] bg-[#13161C]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#232833] px-4 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#F1F5F9]">
                  <Terminal className="h-3.5 w-3.5 text-[#E06C3A] shrink-0" />
                  <span>{step.title}</span>
                </span>
                <button
                  type="button"
                  onClick={() => copyText(step.id, step.code)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] cursor-pointer"
                >
                  {copiedId === step.id ? (
                    <Check className="h-3.5 w-3.5 text-[#A3E635]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === step.id ? 'কপি হয়েছে' : 'কপি'}</span>
                </button>
              </div>
              <pre className="flex-1 overflow-x-auto bg-[#0D1015] p-4 font-mono text-xs leading-6 text-[#D8DEE9]">
                {step.code}
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Endpoints table */}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-[#F1F5F9]">REST ও SSE এন্ডপয়েন্টসমূহ</h2>
        <div className="overflow-x-auto rounded-lg border border-[#232833] bg-[#13161C]">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#232833] text-[#8A94A6]">
                <th className="w-24 px-4 py-3 font-medium">মেথড</th>
                <th className="px-4 py-3 font-medium">পাথ</th>
                <th className="px-4 py-3 font-medium">বিবরণ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232D]">
              {ENDPOINTS.map((ep) => (
                <tr key={`${ep.method}-${ep.path}`} className="hover:bg-[#171B23]">
                  <td className="px-4 py-3 font-mono font-semibold text-[#F4A582]">{ep.method}</td>
                  <td className="px-4 py-3 font-mono text-[#F1F5F9]">{ep.path}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{ep.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Code snippet tester */}
      <section>
        <div className="overflow-hidden rounded-lg border border-[#232833] bg-[#0D1015]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232833] bg-[#13161C] px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-md border border-[#232833] bg-[#0D1015] p-0.5">
              {(
                [
                  { id: 'curl', label: 'cURL' },
                  { id: 'js', label: 'JavaScript' },
                  { id: 'py', label: 'Python' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLang(tab.id)}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    lang === tab.id
                      ? 'bg-[#1F2530] text-[#F1F5F9]'
                      : 'text-[#8A94A6] hover:text-[#E2E8F0]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => copyText('snippet', snippet)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors cursor-pointer"
            >
              {copiedId === 'snippet' ? (
                <Check className="h-3.5 w-3.5 text-[#A3E635]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedId === 'snippet' ? 'কপি হয়েছে' : 'স্নপেট কপি'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-xs leading-6 text-[#D8DEE9]">
            {snippet}
          </pre>
        </div>
      </section>
    </div>
  );
}
