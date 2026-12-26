import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, Image as ImageIcon } from 'lucide-react';
import { downloadTextFile } from '../utils/configGen';

const SHOWCASE_IMAGES = [
  {
    id: 'banner',
    title: 'GitHub Banner / Social Preview',
    subtitle: 'README-এর শীর্ষে এবং Repository Social Preview-তে ব্যবহারের জন্য',
    filename: 'rustswap-github-banner.jpg',
    url: '/src/assets/images/github_banner_hero_1798317264249.jpg',
  },
  {
    id: 'pipeline',
    title: '6-Stage Pipeline Diagram',
    subtitle: 'SCRFD → Umeyama → ArcFace → Swap → Restore → BiSeNet Blend',
    filename: 'rustswap-pipeline-diagram.jpg',
    url: '/src/assets/images/screenshot_pipeline_diagram_1798317262970.jpg',
  },
  {
    id: 'studio-concept',
    title: 'Studio UI Concept Screenshot',
    subtitle: 'ফেস ল্যান্ডমার্ক ও Before/After ইন্টারফেসের ভিজ্যুয়াল কনসেপ্ট প্রিভিউ',
    filename: 'rustswap-studio-preview.jpg',
    url: '/src/assets/images/screenshot_studio_ui_1798317263508.jpg',
  },
];

const REPO_NAME = 'rustswap-server';
const DESC_EN =
  'High-accuracy web-based face swap server built with Rust, Axum & ONNX Runtime (SCRFD, ArcFace, InSwapper, GFPGAN/CodeFormer, BiSeNet) + Web Studio.';
const DESC_BN =
  'Rust (Axum + ONNX Runtime) দিয়ে তৈরি হাই-একুরেসি ওয়েব-বেসড ফেস সোয়াপ সার্ভার এবং ইন্টার‍্যাক্টিভ অ্যালাইনমেন্ট ওয়েব স্টুডিও।';
const TOPICS = [
  'rust',
  'axum',
  'onnx-runtime',
  'face-swap',
  'computer-vision',
  'insightface',
  'arcface',
  'gfpgan',
  'codeformer',
  'bisenet',
  'react',
  'typescript',
  'docker',
  'cuda',
];
const RELEASE_NOTES = `## RustSwap v0.1.0

- Standalone Rust (\`Axum 0.8\` + \`Tokio\` + \`ort\`) 6-stage face swap server under \`rust-server/\`
- SCRFD multi-stride detection, Umeyama 2D SVD alignment, ArcFace 512-d embedding + \`emap\` projection
- Optional \`GFPGANv1.4\` / \`CodeFormer\` 512×512 face restoration & \`BiSeNet\` occlusion-aware masking with Reinhard CIE-LAB color transfer
- Async job queue with SSE real-time progress streaming
- CPU & CUDA 12 Dockerfiles, \`docker-compose.yml\`, and model download script
- Interactive React Web Studio with 5-point landmark alignment, Before/After slider, source code explorer, and one-click ZIP export`;

export function GitHubKitView() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [readme, setReadme] = useState<string>('');
  const [loadingReadme, setLoadingReadme] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/github-readme');
        const data = await res.json();
        if (active && data.ok) {
          setReadme(data.content || '');
        }
      } catch {
        // leave empty if unavailable
      } finally {
        if (active) setLoadingReadme(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const downloadImage = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-8">
      {/* Intro */}
      <section className="rounded-lg border border-[#232833] bg-[#13161C] p-5">
        <h2 className="text-lg font-semibold text-[#F1F5F9]">GitHub রিপোজিটরি কিট ও স্ক্রিনশট</h2>
        <p className="mt-1 text-xs leading-5 text-[#94A3B8]">
          প্রোজেক্টের রুটে ইতোমধ্যেই <span className="font-mono text-[#E2E8F0]">README.md</span>,{' '}
          <span className="font-mono text-[#E2E8F0]">LICENSE (MIT)</span>,{' '}
          <span className="font-mono text-[#E2E8F0]">CONTRIBUTING.md</span>,{' '}
          <span className="font-mono text-[#E2E8F0]">GITHUB_METADATA.md</span> এবং{' '}
          <span className="font-mono text-[#E2E8F0]">.github/workflows/ci.yml</span> যুক্ত করা হয়েছে।
          নিচ থেকে স্ক্রিনশট ডাউনলোড ও রিপোজিটরি ডেসক্রিপশন কপি করে নিতে পারবেন।
        </p>
      </section>

      {/* Screenshots & Banner gallery */}
      <section>
        <div className="mb-4 flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-[#E06C3A]" />
          <h3 className="text-base font-semibold text-[#F1F5F9]">ব্যানার ও স্ক্রিনশট গ্যালারি</h3>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {SHOWCASE_IMAGES.map((img) => (
            <div
              key={img.id}
              className="flex flex-col overflow-hidden rounded-lg border border-[#232833] bg-[#13161C]"
            >
              <div className="aspect-video w-full overflow-hidden bg-[#0D1015]">
                <img
                  src={img.url}
                  alt={img.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#F1F5F9]">{img.title}</h4>
                  <p className="mt-1 text-xs leading-5 text-[#8A94A6]">{img.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadImage(img.url, img.filename)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#2B3240] bg-[#1A1F29] px-3 py-2 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#E06C3A]" />
                  <span>ইমেজ ডাউনলোড</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Repository metadata copy blocks */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Repo Name */}
        <div className="rounded-lg border border-[#232833] bg-[#13161C] p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-[#CBD5E1]">প্রস্তাবিত রিপোজিটরি নাম</span>
            <button
              type="button"
              onClick={() => copy('name', REPO_NAME)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] cursor-pointer"
            >
              {copiedKey === 'name' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'name' ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
          <p className="rounded-md bg-[#0D1015] px-3 py-2 font-mono text-sm text-[#F4A582]">
            {REPO_NAME}
          </p>
        </div>

        {/* Topics */}
        <div className="rounded-lg border border-[#232833] bg-[#13161C] p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-[#CBD5E1]">GitHub Topics (Tags)</span>
            <button
              type="button"
              onClick={() => copy('topics', TOPICS.join(', '))}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] cursor-pointer"
            >
              {copiedKey === 'topics' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'topics' ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
          <p className="rounded-md bg-[#0D1015] px-3 py-2 font-mono text-xs leading-6 text-[#CBD5E1]">
            {TOPICS.join(' · ')}
          </p>
        </div>

        {/* English About Description */}
        <div className="rounded-lg border border-[#232833] bg-[#13161C] p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-[#CBD5E1]">About ডেসক্রিপশন (English)</span>
            <button
              type="button"
              onClick={() => copy('desc-en', DESC_EN)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] cursor-pointer"
            >
              {copiedKey === 'desc-en' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'desc-en' ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
          <p className="rounded-md bg-[#0D1015] px-3 py-2.5 text-xs leading-5 text-[#E2E8F0]">
            {DESC_EN}
          </p>
        </div>

        {/* Bengali About Description */}
        <div className="rounded-lg border border-[#232833] bg-[#13161C] p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-[#CBD5E1]">About ডেসক্রিপশন (বাংলা)</span>
            <button
              type="button"
              onClick={() => copy('desc-bn', DESC_BN)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#94A3B8] hover:bg-[#1E232D] hover:text-[#F1F5F9] cursor-pointer"
            >
              {copiedKey === 'desc-bn' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'desc-bn' ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
          <p className="rounded-md bg-[#0D1015] px-3 py-2.5 text-xs leading-5 text-[#E2E8F0]">
            {DESC_BN}
          </p>
        </div>
      </section>

      {/* Release notes */}
      <section className="overflow-hidden rounded-lg border border-[#232833] bg-[#0D1015]">
        <div className="flex items-center justify-between border-b border-[#232833] bg-[#13161C] px-4 py-2.5">
          <span className="text-xs font-medium text-[#F1F5F9]">রিলিজ নোটস টেমপ্লেট (v0.1.0)</span>
          <button
            type="button"
            onClick={() => copy('release', RELEASE_NOTES)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] cursor-pointer"
          >
            {copiedKey === 'release' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey === 'release' ? 'কপি হয়েছে' : 'কপি'}</span>
          </button>
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-xs leading-6 text-[#D8DEE9]">
          {RELEASE_NOTES}
        </pre>
      </section>

      {/* Full README preview */}
      <section className="overflow-hidden rounded-lg border border-[#232833] bg-[#0D1015]">
        <div className="flex items-center justify-between gap-2 border-b border-[#232833] bg-[#13161C] px-4 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#F1F5F9]">
            <FileText className="h-3.5 w-3.5 text-[#E06C3A]" />
            <span>README.md (সোর্স প্রিভিউ)</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!readme}
              onClick={() => copy('readme', readme)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] disabled:opacity-50 cursor-pointer"
            >
              {copiedKey === 'readme' ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'readme' ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
            <button
              type="button"
              disabled={!readme}
              onClick={() => downloadTextFile('README.md', readme, 'text/markdown;charset=utf-8')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E06C3A] px-2.5 py-1 text-xs font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>সেভ</span>
            </button>
          </div>
        </div>
        <pre className="max-h-[420px] overflow-auto p-4 font-mono text-xs leading-6 text-[#D8DEE9]">
          {loadingReadme ? 'README.md লোড হচ্ছে...' : readme || 'README.md পাওয়া যায়নি'}
        </pre>
      </section>
    </div>
  );
}
