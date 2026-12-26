import type { ColorTransferMode, Landmark5, SwapMetrics } from '../types';

export interface Affine2D {
  a: number;
  b: number;
  tx: number;
  c: number;
  d: number;
  ty: number;
  rotationDeg: number;
  scale: number;
}

/**
 * Exact closed-form 2D Umeyama similarity transform (rotation + uniform scale + translation).
 * Mirrors `rust-server/src/pipeline/align.rs` mathematically.
 */
export function estimateSimilarity2D(
  src: Array<{ x: number; y: number }>,
  dst: Array<{ x: number; y: number }>,
): Affine2D {
  const n = src.length;
  let smx = 0;
  let smy = 0;
  let dmx = 0;
  let dmy = 0;
  for (let i = 0; i < n; i++) {
    smx += src[i].x;
    smy += src[i].y;
    dmx += dst[i].x;
    dmy += dst[i].y;
  }
  smx /= n;
  smy /= n;
  dmx /= n;
  dmy /= n;

  // Complex least-squares optimum for 2D similarity without reflection
  let numReal = 0;
  let numImag = 0;
  let denom = 0;
  for (let i = 0; i < n; i++) {
    const sx = src[i].x - smx;
    const sy = src[i].y - smy;
    const dx = dst[i].x - dmx;
    const dy = dst[i].y - dmy;
    // (dx + i*dy) * conj(sx + i*sy)
    numReal += dx * sx + dy * sy;
    numImag += dy * sx - dx * sy;
    denom += sx * sx + sy * sy;
  }

  if (denom < 1e-6) {
    return { a: 1, b: 0, tx: dmx - smx, c: 0, d: 1, ty: dmy - smy, rotationDeg: 0, scale: 1 };
  }

  const a = numReal / denom;
  const c = numImag / denom;
  const b = -c;
  const d = a;
  const scale = Math.hypot(a, c);
  const rotationDeg = (Math.atan2(c, a) * 180) / Math.PI;
  const tx = dmx - (a * smx + b * smy);
  const ty = dmy - (c * smx + d * smy);

  return { a, b, tx, c, d, ty, rotationDeg, scale };
}

function srgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const rl = lin(r);
  const gl = lin(g);
  const bl = lin(b);
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = 0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl;
  const z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labToSrgb(l: number, a: number, b: number): [number, number, number] {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const invF = (t: number) => {
    const t3 = t * t * t;
    return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
  };
  const x = 0.95047 * invF(fx);
  const y = invF(fy);
  const z = 1.08883 * invF(fz);
  const rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const gl = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  const gamma = (c: number) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
    return Math.min(255, Math.max(0, Math.round(v * 255)));
  };
  return [gamma(rl), gamma(gl), gamma(bl)];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবি লোড করা যায়নি'));
    img.src = src;
  });
}

export interface LocalBlendParams {
  sourceUrl: string;
  targetUrl: string;
  sourceLandmarks: Landmark5;
  targetLandmarks: Landmark5;
  colorTransfer: ColorTransferMode;
  maskFeather: number; // 0..40
  blendOpacity: number; // 0.1..1.0
  maskExpand: number; // 0.8..1.3
}

/**
 * Real client-side preview engine:
 * 1. Computes Umeyama 2D similarity matrix from the 5 user/preset landmarks.
 * 2. Warps source face onto target canvas in exact pose & scale.
 * 3. Computes smooth feathered elliptical facial hull mask aligned to target eyes/mouth.
 * 4. Runs Reinhard CIE-LAB or Mean/Std RGB color matching inside the mask.
 * 5. Composites cleanly back onto target canvas.
 */
export async function runLocalAlignmentPreview(
  params: LocalBlendParams,
): Promise<{ resultUrl: string; metrics: SwapMetrics }> {
  const t0 = performance.now();
  const [srcImg, tgtImg] = await Promise.all([
    loadImage(params.sourceUrl),
    loadImage(params.targetUrl),
  ]);

  const maxDim = 1280;
  const scaleFactor = Math.min(1, maxDim / Math.max(tgtImg.naturalWidth, tgtImg.naturalHeight));
  const w = Math.max(1, Math.round(tgtImg.naturalWidth * scaleFactor));
  const h = Math.max(1, Math.round(tgtImg.naturalHeight * scaleFactor));

  const srcPts = params.sourceLandmarks.map((p) => ({
    x: p.x * srcImg.naturalWidth,
    y: p.y * srcImg.naturalHeight,
  }));
  const tgtPts = params.targetLandmarks.map((p) => ({
    x: p.x * w,
    y: p.y * h,
  }));

  const affine = estimateSimilarity2D(srcPts, tgtPts);

  // Draw target base canvas
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = w;
  baseCanvas.height = h;
  const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true })!;
  baseCtx.drawImage(tgtImg, 0, 0, w, h);

  // Draw aligned source onto scratch canvas
  const warpCanvas = document.createElement('canvas');
  warpCanvas.width = w;
  warpCanvas.height = h;
  const warpCtx = warpCanvas.getContext('2d', { willReadFrequently: true })!;
  warpCtx.save();
  warpCtx.setTransform(affine.a, affine.c, affine.b, affine.d, affine.tx, affine.ty);
  warpCtx.imageSmoothingEnabled = true;
  warpCtx.imageSmoothingQuality = 'high';
  warpCtx.drawImage(srcImg, 0, 0);
  warpCtx.restore();

  // Compute oriented elliptical mask geometry from target eye center, mouth center & inter-ocular distance
  const eyeMidX = (tgtPts[0].x + tgtPts[1].x) * 0.5;
  const eyeMidY = (tgtPts[0].y + tgtPts[1].y) * 0.5;
  const mouthMidX = (tgtPts[3].x + tgtPts[4].x) * 0.5;
  const mouthMidY = (tgtPts[3].y + tgtPts[4].y) * 0.5;
  const iod = Math.hypot(tgtPts[1].x - tgtPts[0].x, tgtPts[1].y - tgtPts[0].y);
  const eyeMouth = Math.hypot(mouthMidX - eyeMidX, mouthMidY - eyeMidY);
  const faceAngle = Math.atan2(tgtPts[1].y - tgtPts[0].y, tgtPts[1].x - tgtPts[0].x);
  const centerX = (eyeMidX + mouthMidX) * 0.5 + (tgtPts[2].x - (eyeMidX + mouthMidX) * 0.5) * 0.25;
  const centerY = eyeMidY + (mouthMidY - eyeMidY) * 0.42;
  const rx = Math.max(12, iod * 0.98 * params.maskExpand);
  const ry = Math.max(16, Math.max(eyeMouth * 1.28, iod * 1.18) * params.maskExpand);

  const cosA = Math.cos(-faceAngle);
  const sinA = Math.sin(-faceAngle);
  const featherRatio = 0.2 + (params.maskFeather / 40) * 0.45;
  const innerLimit = Math.max(0.2, 1.0 - featherRatio);

  const minX = Math.max(0, Math.floor(centerX - Math.max(rx, ry) * 1.25));
  const minY = Math.max(0, Math.floor(centerY - Math.max(rx, ry) * 1.25));
  const maxX = Math.min(w, Math.ceil(centerX + Math.max(rx, ry) * 1.25));
  const maxY = Math.min(h, Math.ceil(centerY + Math.max(rx, ry) * 1.25));
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);

  const bgData = baseCtx.getImageData(minX, minY, bw, bh);
  const fgData = warpCtx.getImageData(minX, minY, bw, bh);

  // Collect interior color statistics for Reinhard CIE-LAB / RGB matching
  const sMean = [0, 0, 0];
  const tMean = [0, 0, 0];
  const sSq = [0, 0, 0];
  const tSq = [0, 0, 0];
  let count = 0;

  if (params.colorTransfer !== 'none') {
    for (let ly = 0; ly < bh; ly++) {
      const py = minY + ly - centerY;
      for (let lx = 0; lx < bw; lx++) {
        const px = minX + lx - centerX;
        const ux = (px * cosA - py * sinA) / rx;
        const uy = (px * sinA + py * cosA) / ry;
        if (ux * ux + uy * uy > 0.65) continue;

        const idx = (ly * bw + lx) * 4;
        if (fgData.data[idx + 3] < 200) continue;

        const sc =
          params.colorTransfer === 'reinhard_lab'
            ? srgbToLab(fgData.data[idx], fgData.data[idx + 1], fgData.data[idx + 2])
            : [fgData.data[idx], fgData.data[idx + 1], fgData.data[idx + 2]];
        const tc =
          params.colorTransfer === 'reinhard_lab'
            ? srgbToLab(bgData.data[idx], bgData.data[idx + 1], bgData.data[idx + 2])
            : [bgData.data[idx], bgData.data[idx + 1], bgData.data[idx + 2]];

        for (let ch = 0; ch < 3; ch++) {
          sMean[ch] += sc[ch];
          tMean[ch] += tc[ch];
          sSq[ch] += sc[ch] * sc[ch];
          tSq[ch] += tc[ch] * tc[ch];
        }
        count++;
      }
    }
  }

  const sScale = [1, 1, 1];
  if (count > 24) {
    for (let ch = 0; ch < 3; ch++) {
      sMean[ch] /= count;
      tMean[ch] /= count;
      const sVar = Math.max(1, sSq[ch] / count - sMean[ch] * sMean[ch]);
      const tVar = Math.max(1, tSq[ch] / count - tMean[ch] * tMean[ch]);
      sScale[ch] = Math.min(1.42, Math.max(0.68, Math.sqrt(tVar) / Math.sqrt(sVar)));
    }
  }

  // Blend aligned + color-matched pixels back with smoothstep feathering
  for (let ly = 0; ly < bh; ly++) {
    const py = minY + ly - centerY;
    for (let lx = 0; lx < bw; lx++) {
      const px = minX + lx - centerX;
      const ux = (px * cosA - py * sinA) / rx;
      const uy = (px * sinA + py * cosA) / ry;
      const dist = Math.hypot(ux, uy);
      if (dist >= 1.0) continue;

      const idx = (ly * bw + lx) * 4;
      const srcAlpha = fgData.data[idx + 3] / 255;
      if (srcAlpha <= 0.01) continue;

      let maskAlpha = 1;
      if (dist > innerLimit) {
        const t = (1.0 - dist) / (1.0 - innerLimit);
        maskAlpha = t * t * (3 - 2 * t);
      }
      const alpha = maskAlpha * srcAlpha * params.blendOpacity;

      let fr = fgData.data[idx];
      let fg = fgData.data[idx + 1];
      let fb = fgData.data[idx + 2];

      if (params.colorTransfer === 'reinhard_lab' && count > 24) {
        const lab = srgbToLab(fr, fg, fb);
        const nl = (lab[0] - sMean[0]) * sScale[0] + tMean[0];
        const na = (lab[1] - sMean[1]) * sScale[1] + tMean[1];
        const nb = (lab[2] - sMean[2]) * sScale[2] + tMean[2];
        [fr, fg, fb] = labToSrgb(nl, na, nb);
      } else if (params.colorTransfer === 'mean_std_rgb' && count > 24) {
        fr = Math.min(255, Math.max(0, (fr - sMean[0]) * sScale[0] + tMean[0]));
        fg = Math.min(255, Math.max(0, (fg - sMean[1]) * sScale[1] + tMean[1]));
        fb = Math.min(255, Math.max(0, (fb - sMean[2]) * sScale[2] + tMean[2]));
      }

      bgData.data[idx] = Math.round(bgData.data[idx] * (1 - alpha) + fr * alpha);
      bgData.data[idx + 1] = Math.round(bgData.data[idx + 1] * (1 - alpha) + fg * alpha);
      bgData.data[idx + 2] = Math.round(bgData.data[idx + 2] * (1 - alpha) + fb * alpha);
    }
  }

  baseCtx.putImageData(bgData, minX, minY);

  return {
    resultUrl: baseCanvas.toDataURL('image/png'),
    metrics: {
      mode: 'browser_preview',
      elapsedMs: Math.round(performance.now() - t0),
      rotationDeg: Number(affine.rotationDeg.toFixed(1)),
      scaleRatio: Number(affine.scale.toFixed(2)),
      width: w,
      height: h,
      maskUsed: 'elliptical_feather',
    },
  };
}
