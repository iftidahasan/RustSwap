import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Code2,
  Cpu,
  Download,
  Menu,
  SlidersHorizontal,
  TerminalSquare,
  X,
} from 'lucide-react';
import type {
  PipelineConfig,
  RustFileEntry,
  ServerHealth,
  SwapHistoryItem,
  TabId,
} from './types';
import { PRESET_CONFIGS } from './data/presets';
import { StudioView } from './components/StudioView';
import { CodeExplorerView } from './components/CodeExplorerView';
import { PipelineView } from './components/PipelineView';
import { ApiDocsView } from './components/ApiDocsView';
import { GitHubKitView } from './components/GitHubKitView';

const STORAGE_CONFIG = 'rustswap_config_v1';
const STORAGE_URL = 'rustswap_server_url_v1';
const STORAGE_HISTORY = 'rustswap_history_v1';

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'studio', label: 'স্টুডিও', breadcrumb: 'ফেস সোয়াপ স্টুডিও', icon: SlidersHorizontal },
  { id: 'code', label: 'সোর্স কোড', breadcrumb: 'Rust সার্ভার কোড', icon: Code2 },
  { id: 'pipeline', label: 'পাইপলাইন ও কনফিগ', breadcrumb: 'একুরেসি পাইপলাইন', icon: Cpu },
  { id: 'api', label: 'API ও ডিপ্লয়', breadcrumb: 'ডিপ্লয় ও ডকুমেন্টেশন', icon: TerminalSquare },
  { id: 'github', label: 'GitHub কিট', breadcrumb: 'GitHub ও স্ক্রিনশট', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [serverUrl, setServerUrl] = useState<string>(() => {
    return localStorage.getItem(STORAGE_URL) || 'http://127.0.0.1:8080';
  });

  const [config, setConfig] = useState<PipelineConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONFIG);
      if (saved) return JSON.parse(saved) as PipelineConfig;
    } catch {
      // ignore corrupted storage
    }
    return PRESET_CONFIGS.balanced.config;
  });

  const [history, setHistory] = useState<SwapHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_HISTORY);
      if (saved) return JSON.parse(saved) as SwapHistoryItem[];
    } catch {
      // ignore corrupted storage
    }
    return [];
  });

  const [rustFiles, setRustFiles] = useState<RustFileEntry[]>([]);
  const [rustTotalBytes, setRustTotalBytes] = useState(0);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesError, setFilesError] = useState<string | null>(null);

  const [serverHealth, setServerHealth] = useState<ServerHealth>({
    connected: false,
    engineLoaded: false,
  });
  const [checkingServer, setCheckingServer] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_CONFIG, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    localStorage.setItem(STORAGE_URL, serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history.slice(0, 8)));
    } catch {
      // ignore quota exceeded for large data URLs
    }
  }, [history]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/rust-server/files');
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'সোর্স ফাইল লোড করা যায়নি');
        }
        setRustFiles(data.files || []);
        setRustTotalBytes(data.totalBytes || 0);
      } catch (err) {
        if (!active) return;
        setFilesError(err instanceof Error ? err.message : 'সোর্স ফাইল লোড করা যায়নি');
      } finally {
        if (active) setFilesLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const checkServerHealth = useCallback(async () => {
    setCheckingServer(true);
    try {
      const clean = serverUrl.replace(/\/+$/, '');
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${clean}/api/health`, { signal: controller.signal });
      clearTimeout(timeout);
      const data = await res.json();
      setServerHealth({
        connected: Boolean(res.ok && data.ok),
        engineLoaded: Boolean(data.engine_loaded),
        executionProvider: data.execution_provider,
        version: data.version,
        loadError: data.load_error ?? null,
        checkedAt: Date.now(),
      });
    } catch {
      setServerHealth({
        connected: false,
        engineLoaded: false,
        checkedAt: Date.now(),
      });
    } finally {
      setCheckingServer(false);
    }
  }, [serverUrl]);

  const handleDownloadZip = () => {
    const a = document.createElement('a');
    a.href = '/api/rust-server/download';
    a.download = 'rustswap-server.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleAddHistory = (item: SwapHistoryItem) => {
    setHistory((prev) => [item, ...prev].slice(0, 8));
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#F1F5F9] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-[244px] lg:flex-col lg:shrink-0 border-r border-[#232833] bg-[#0E1015]">
        <div className="flex h-16 items-center px-5 border-b border-[#232833]">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="text-lg font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            RustSwap
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1A1F29] text-[#F1F5F9]'
                    : 'text-[#8A94A6] hover:bg-[#151921] hover:text-[#E2E8F0]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E06C3A]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#232833] p-4 space-y-3">
          <p className="text-xs leading-5 text-[#8A94A6]">
            Axum + ONNX Runtime দিয়ে তৈরি স্বয়ংসম্পূর্ণ Rust ফেস সোয়াপ সার্ভার।
          </p>
          <button
            type="button"
            onClick={handleDownloadZip}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[#2B3240] bg-[#161A22] px-3 py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#1F2530] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#E06C3A]" />
            <span>প্রোজেক্ট ZIP ডাউনলোড</span>
          </button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-[#232833] bg-[#0E1015]">
            <div className="flex h-16 items-center justify-between px-5 border-b border-[#232833]">
              <span
                className="text-lg font-bold tracking-tight text-[#F1F5F9]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                RustSwap
              </span>
              <button
                type="button"
                aria-label="মেনু বন্ধ করুন"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1.5 text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1A1F29] text-[#F1F5F9]'
                        : 'text-[#8A94A6] hover:bg-[#151921] hover:text-[#E2E8F0]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E06C3A]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#232833] bg-[#0B0D11]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="মেনু খুলুন"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-[#94A3B8] hover:bg-[#171B23] hover:text-[#F1F5F9] lg:hidden shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#8A94A6] hidden sm:inline whitespace-nowrap">RustSwap</span>
              <span className="text-[#525D70] hidden sm:inline">/</span>
              <span className="font-semibold text-[#F1F5F9] truncate">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 rounded-md bg-[#E06C3A] px-3.5 py-2 text-xs font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ZIP ডাউনলোড</span>
          </button>
        </header>

        {/* Active View Content */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeTab === 'studio' && (
            <StudioView
              serverUrl={serverUrl}
              onServerUrlChange={setServerUrl}
              serverHealth={serverHealth}
              checkingServer={checkingServer}
              onCheckServer={checkServerHealth}
              config={config}
              onConfigChange={setConfig}
              history={history}
              onAddHistory={handleAddHistory}
              onDeleteHistory={handleDeleteHistory}
              onDownloadZip={handleDownloadZip}
            />
          )}

          {activeTab === 'code' && (
            <CodeExplorerView
              files={rustFiles}
              loading={filesLoading}
              error={filesError}
              totalBytes={rustTotalBytes}
              onDownloadZip={handleDownloadZip}
            />
          )}

          {activeTab === 'pipeline' && (
            <PipelineView config={config} onConfigChange={setConfig} />
          )}

          {activeTab === 'api' && <ApiDocsView serverUrl={serverUrl} config={config} />}

          {activeTab === 'github' && <GitHubKitView />}
        </main>
      </div>
    </div>
  );
}
