import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderArchive, Search } from 'lucide-react';
import type { RustFileEntry } from '../types';
import { downloadTextFile } from '../utils/configGen';

interface CodeExplorerViewProps {
  files: RustFileEntry[];
  loading: boolean;
  error: string | null;
  totalBytes: number;
  onDownloadZip: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Lightweight deterministic token highlighter (zero dangerouslySetInnerHTML, pure React nodes).
 */
function highlightLine(line: string, lang: string): React.ReactNode {
  if (lang === 'rust') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('///')) {
      return <span className="text-[#6B768A] italic">{line}</span>;
    }
    const regex =
      /("(?:\\.|[^"\\])*"|\b(?:pub|fn|struct|enum|impl|let|mut|const|match|if|else|for|in|return|async|await|use|mod|where|type|loop|while|as|ref|move|Some|None|Ok|Err|Result|Option|Self)\b|\b\d+(?:\.\d+)?(?:f32|f64|u8|u16|u32|usize|i32)?\b|#\[[^\]]+\])/g;
    const parts = line.split(regex);
    return parts.map((part, i) => {
      if (!part) return null;
      if (part.startsWith('"')) {
        return <span key={i} className="text-[#A5D6A7]">{part}</span>;
      }
      if (part.startsWith('#[')) {
        return <span key={i} className="text-[#D2A8FF]">{part}</span>;
      }
      if (/^\d/.test(part)) {
        return <span key={i} className="text-[#79C0FF]">{part}</span>;
      }
      if (
        /^(pub|fn|struct|enum|impl|let|mut|const|match|if|else|for|in|return|async|await|use|mod|where|type|loop|while|as|ref|move)$/.test(
          part,
        )
      ) {
        return <span key={i} className="text-[#F48771]">{part}</span>;
      }
      if (/^(Some|None|Ok|Err|Result|Option|Self)$/.test(part)) {
        return <span key={i} className="text-[#F2CC60]">{part}</span>;
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  }

  if (lang === 'toml' || lang === 'bash' || lang === 'yaml' || lang === 'dockerfile' || lang === 'python') {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) {
      return <span className="text-[#6B768A] italic">{line}</span>;
    }
    if (lang === 'toml' && trimmed.startsWith('[') && trimmed.endsWith(']')) {
      return <span className="text-[#F48771] font-medium">{line}</span>;
    }
  }

  return line;
}

export function CodeExplorerView({
  files,
  loading,
  error,
  totalBytes,
  onDownloadZip,
}: CodeExplorerViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>('src/pipeline/mod.rs');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.path.toLowerCase().includes(q) || f.content.toLowerCase().includes(q),
    );
  }, [files, query]);

  const activeFile = useMemo(() => {
    return (
      filtered.find((f) => f.path === selectedPath) ??
      files.find((f) => f.path === selectedPath) ??
      filtered[0] ??
      files[0]
    );
  }, [files, filtered, selectedPath]);

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-[#232833] bg-[#13161C] p-10 text-center text-sm text-[#94A3B8]">
        Rust সার্ভারের সোর্স ফাইল লোড হচ্ছে...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#232833] bg-[#13161C] p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">
            পূর্ণাঙ্গ Rust সার্ভার প্রোজেক্ট (rustswap-server)
          </h2>
          <p className="mt-1 text-xs text-[#8A94A6] tabular-nums">
            {files.length}টি ফাইল · মোট {formatBytes(totalBytes)} · Axum 0.8 + Tokio + ort (ONNX Runtime) + nalgebra SVD
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center gap-2 rounded-md bg-[#E06C3A] px-4 py-2 text-xs font-semibold text-[#0B0D11] hover:bg-[#EC7C4C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderArchive className="h-4 w-4" />
          <span>সম্পূর্ণ ZIP ডাউনলোড</span>
        </button>
      </div>

      {/* Explorer split pane */}
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-[#232833] bg-[#13161C] lg:grid-cols-[290px_1fr]">
        {/* File tree sidebar */}
        <div className="border-b border-[#232833] lg:border-b-0 lg:border-r">
          <div className="border-b border-[#232833] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B768A]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ফাইল বা কোড খুঁজুন..."
                className="w-full rounded-md border border-[#232833] bg-[#0D1015] py-1.5 pl-8 pr-3 text-xs text-[#E2E8F0] placeholder-[#5B6577] focus:border-[#E06C3A] focus:outline-none"
              />
            </div>
          </div>
          <div className="max-h-[560px] overflow-y-auto py-1">
            {filtered.map((file) => {
              const active = activeFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E06C3A]/15 text-[#F4A582] font-medium'
                      : 'text-[#CBD5E1] hover:bg-[#1C212B]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="font-mono truncate">{file.path}</span>
                  </span>
                  <span className="text-[11px] text-[#6B768A] tabular-nums shrink-0">
                    {formatBytes(file.size)}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-[#6B768A]">
                কোনো ফাইল পাওয়া যায়নি
              </p>
            )}
          </div>
        </div>

        {/* Code viewer */}
        <div className="flex min-w-0 flex-col bg-[#0D1015]">
          {activeFile && (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-[#232833] bg-[#13161C] px-4 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-medium text-[#F1F5F9] truncate">
                    rustswap-server/{activeFile.path}
                  </span>
                  <span className="text-xs text-[#6B768A] tabular-nums shrink-0">
                    · {activeFile.content.split('\n').length} লাইন
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[#A3E635]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        activeFile.path.split('/').pop() || 'file.txt',
                        activeFile.content,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#232833] bg-[#1A1F29] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#232A38] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>ডাউনলোড</span>
                  </button>
                </div>
              </div>

              <div className="max-h-[560px] overflow-auto p-4 font-mono text-[12.5px] leading-6 text-[#D8DEE9]">
                <table className="w-full border-collapse">
                  <tbody>
                    {activeFile.content.split('\n').map((line, idx) => (
                      <tr key={idx} className="hover:bg-[#161B24]">
                        <td className="w-10 select-none pr-4 text-right text-[11px] text-[#525D70] tabular-nums align-top">
                          {idx + 1}
                        </td>
                        <td className="whitespace-pre">{highlightLine(line, activeFile.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
