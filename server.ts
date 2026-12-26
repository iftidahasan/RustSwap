import express from 'express';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import dotenv from 'dotenv';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const RUST_SERVER_ROOT = path.resolve(process.cwd(), 'rust-server');

interface RustFileEntry {
  path: string;
  language: string;
  size: number;
  content: string;
}

function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.sh')) return 'bash';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.includes('dockerfile')) return 'dockerfile';
  return 'text';
}

function collectRustFiles(baseDir: string, currentDir = baseDir): RustFileEntry[] {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results: RustFileEntry[] = [];

  for (const entry of entries) {
    if (entry.name === 'target' || entry.name === '.git' || entry.name.startsWith('.')) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRustFiles(baseDir, fullPath));
    } else if (entry.isFile()) {
      const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
      const content = fs.readFileSync(fullPath, 'utf-8');
      const stat = fs.statSync(fullPath);
      results.push({
        path: relPath,
        language: detectLanguage(relPath),
        size: stat.size,
        content,
      });
    }
  }

  return results.sort((a, b) => {
    const order = (p: string) => {
      if (p === 'README.md') return 0;
      if (p === 'Cargo.toml') return 1;
      if (p === 'config.example.toml') return 2;
      if (p.startsWith('src/main')) return 3;
      if (p.startsWith('src/pipeline/mod')) return 4;
      if (p.startsWith('src/pipeline/')) return 5;
      if (p.startsWith('src/api/')) return 6;
      if (p.startsWith('src/')) return 7;
      if (p.startsWith('scripts/')) return 8;
      return 9;
    };
    const oa = order(a.path);
    const ob = order(b.path);
    if (oa !== ob) return oa - ob;
    return a.path.localeCompare(b.path);
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'rustswap-studio-web',
      rustBundleAvailable: fs.existsSync(RUST_SERVER_ROOT),
    });
  });

  app.get('/api/rust-server/files', (_req, res) => {
    try {
      const files = collectRustFiles(RUST_SERVER_ROOT);
      const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
      res.json({
        ok: true,
        count: files.length,
        totalBytes,
        files,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read rust-server directory',
      });
    }
  });

  app.get('/api/github-readme', (_req, res) => {
    try {
      const readmePath = path.resolve(process.cwd(), 'README.md');
      const content = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf-8') : '';
      res.json({ ok: true, content });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read README.md',
      });
    }
  });

  app.get('/api/rust-server/download', async (_req, res) => {
    try {
      const files = collectRustFiles(RUST_SERVER_ROOT);
      if (files.length === 0) {
        res.status(404).json({ ok: false, error: 'Rust server files not found' });
        return;
      }

      const zip = new JSZip();
      const folder = zip.folder('rustswap-server');
      if (!folder) {
        throw new Error('Failed to initialize ZIP folder');
      }

      for (const file of files) {
        const isExec = file.path.endsWith('.sh') || file.path.endsWith('.py');
        folder.file(file.path, file.content, {
          unixPermissions: isExec ? '755' : '644',
        });
      }

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="rustswap-server.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to build ZIP archive',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const srcAssets = path.resolve(process.cwd(), 'src/assets');
    if (fs.existsSync(srcAssets)) {
      app.use('/src/assets', express.static(srcAssets));
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RustSwap Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
