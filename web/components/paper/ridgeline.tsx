"use client";

import { useEffect, useRef } from "react";

const clamp = (n: number) => Math.min(1, Math.max(0, n));

// A fixed seed keeps the ridgelines still when the viewport changes.
function noise(i: number) {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function rock(x: number) {
  let y = 0;
  for (let scale = 1; scale <= 64; scale *= 2) {
    const i = Math.floor(x / scale);
    y += (noise(i) - 0.5 + (noise(i + 1) - noise(i)) * (x / scale - i)) * scale ** 0.74;
  }
  return y;
}

function paint(canvas: HTMLCanvasElement) {
  const width = canvas.clientWidth;
  const compact = width < 980;
  const unit = compact ? 1.25 : 2;
  const w = (canvas.width = Math.round(width / unit));
  const h = (canvas.height = Math.round(canvas.clientHeight / unit));
  const ctx = canvas.getContext("2d");
  if (!ctx || !w || !h) return;

  const plum = "#6e4fa6";
  const green = "#0e6a47";
  const mint = "#ade6c4";
  const lilac = "#ad8fd5";
  function ink(color: string, alpha: number, x: number, y: number, dx = 1, dy = 1) {
    ctx!.fillStyle = color;
    ctx!.globalAlpha = clamp(alpha);
    ctx!.fillRect(Math.round(x), Math.round(y), dx, dy);
  }

  // Sun and three swifts above the eastern pass.
  const sx = w * (compact ? 0.76 : 0.886);
  const sy = h * (compact ? Math.max(0.18, 17 / h) : 0.31);
  const r = compact ? 13 : 20;
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y));
    ink(lilac, 0.22 - (y / r) * 0.1, sx - half, sy + y, half * 2);
  }
  for (const [x, y] of [
    [-35, -3],
    [-19, -11],
    [-51, -14],
  ] as const) {
    [0, 0, 1, 2, 1, 0, 0].forEach((v, i) => ink(plum, 0.58, sx + x + i, sy + y + v));
  }

  // Carve the snow faces along diagonal gullies cut into the ridge.
  const span = compact ? w * 0.43 : Math.min(w * 0.33, (w - 352) * 0.68);
  for (const side of [0, 1]) {
    for (let i = 0; i < span; i++) {
      const x = side ? w - 1 - i : i;
      const t = i / span;
      const edge = clamp((1 - t) * 2.1) * (compact ? 1 : clamp(((w - 352) / 2 - i) / 64));
      const seed = side * 500 + i;
      const peak = side ? 0.46 : 0.29;
      const top = compact ? 0.825 : side ? 0.38 : 0.26;
      const relief = compact ? 0.27 : 1;
      const snow = Math.round(
        h *
          (top + relief * (Math.abs(t - peak) * 0.87 + Math.min(0, Math.abs(t - peak - 0.27) * 1.5 - 0.11))) +
          rock(seed) * relief,
      );
      for (let j = 0; j < 3; j++) {
        const line =
          j === 0
            ? snow
            : Math.round(
                h * ((compact ? 0.82 : 0.48) + relief * (0.37 * t + j * 0.115)) +
                  rock(seed + j * 231) * relief,
              );
        const tone = j === 0 ? plum : j === 1 ? mint : green;
        const tree = j === 2 ? Math.floor((compact ? 7 : 20) * noise(seed + 86) ** 3 * edge) : 0;
        for (let y = line - tree; y < h; y++) {
          const depth = y - line;
          const fade = clamp((h - y) / (h * (compact ? 0.15 : 0.24))) ** 1.45 * edge;
          const grain = noise(x * 137 + y);
          let density = j === 1 ? 0.67 : 0.31;
          if (!j) {
            const shade = i - peak * span + rock(seed - depth * 0.48) * 2 - depth * 0.35;
            const snowcap = depth + rock(seed + depth * 0.72) * 2;
            density = shade < 0 && snowcap < 35 * relief ? 0.045 : 0.23;
            density *= clamp(1 - depth / (h * 0.45));
          }
          if (depth < 0) {
            const bough = Math.floor((tree + depth) * 0.28 * (0.6 + grain));
            ink(tone, 0.18 * fade, x - bough, y, bough * 2 + 1);
          } else {
            ink(tone, density * fade * (0.74 + grain * 0.48), x, y);
          }
        }
      }
    }
  }
}

export function Ridgeline() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => paint(canvas));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas className="ridgeline" aria-hidden="true" ref={ref} />;
}
