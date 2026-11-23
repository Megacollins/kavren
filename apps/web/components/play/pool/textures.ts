'use client';

import * as THREE from 'three';
import { BALL } from '@/components/game-art';

const cache = new Map<number, THREE.CanvasTexture>();

/** Equirectangular ball texture drawn on a canvas: solid or stripe, white number disc front and back. */
export function ballTexture(n: number): THREE.CanvasTexture {
  const hit = cache.get(n);
  if (hit) return hit;
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const colour = n === 0 ? '#f4f0e6' : n > 8 ? BALL[n - 8] : BALL[n];
  if (n > 8) {
    g.fillStyle = '#f1ece0';
    g.fillRect(0, 0, W, H);
    g.fillStyle = colour;
    g.fillRect(0, H * 0.27, W, H * 0.46);
  } else {
    g.fillStyle = colour;
    g.fillRect(0, 0, W, H);
  }
  if (n === 0) {
    // A small red dot so the cue ball's spin is visible.
    g.fillStyle = '#c8372d';
    for (const x of [W * 0.25, W * 0.75]) {
      g.beginPath();
      g.arc(x, H / 2, 9, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    for (const x of [W * 0.25, W * 0.75]) {
      g.fillStyle = '#f1ece0';
      g.beginPath();
      g.ellipse(x, H / 2, 46, 46, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#121212';
      g.font = `700 ${n > 9 ? 50 : 58}px Archivo, Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n), x, H / 2 + 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(n, t);
  return t;
}

/** Fine cloth noise for the felt. */
export function feltTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  let seed = 1234567;
  for (let i = 0; i < S * S; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const v = 128 + ((seed >> 16) % 22) - 11;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 7);
  return t;
}
