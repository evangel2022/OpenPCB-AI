// SPDX-License-Identifier: Apache-2.0
// Generates the OpenPCB AI application icons (PNG + ICO) with zero external dependencies.
// Run: node scripts/gen-icons.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const paths = [
  [70, 150, 110, 150],
  [110, 150, 110, 100],
  [110, 100, 150, 100],
  [150, 100, 150, 160],
  [150, 160, 188, 160],
  [70, 100, 150, 100],
];
const nodes = [
  [70, 100, 12, '#ffd166'],
  [70, 150, 12, '#ffd166'],
  [188, 160, 12, '#ffd166'],
  [150, 100, 10, '#38bdf8'],
  [150, 160, 10, '#38bdf8'],
  [110, 150, 10, '#38bdf8'],
];
const segDist = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};
const insideRoundRect = (x, y) => {
  const r = 44 / 256;
  const nx = x / 256;
  const ny = y / 256;
  const ax = Math.min(nx, 1 - nx);
  const ay = Math.min(ny, 1 - ny);
  if (ax < r && ay < r) return Math.hypot(r - ax, r - ay) <= r;
  return nx >= 0.03 && nx <= 0.97 && ny >= 0.03 && ny <= 0.97;
};

function render(size) {
  const S = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = ((px + (sx + 0.5) / S) / size) * 256;
          const y = ((py + (sy + 0.5) / S) / size) * 256;
          let col = [0, 0, 0, 0];
          if (insideRoundRect(x, y)) {
            const t = (x + y) / 512;
            const c1 = hex('#1d2733');
            const c2 = hex('#0d1116');
            col = [
              c1[0] + (c2[0] - c1[0]) * t,
              c1[1] + (c2[1] - c1[1]) * t,
              c1[2] + (c2[2] - c1[2]) * t,
              255,
            ];
            const ax = Math.min(x, 256 - x);
            const ay = Math.min(y, 256 - y);
            const edge = Math.min(ax, ay);
            if (edge < 12) {
              const b = hex('#2b3a4a');
              col = [b[0], b[1], b[2], 255];
            } else if (edge >= 40 && edge <= 46) {
              if ((Math.floor(x / 10) + Math.floor(y / 10)) % 2 === 0) {
                const b = hex('#3a4a5a');
                col = [b[0], b[1], b[2], 255];
              }
            }
            for (const [x1, y1, x2, y2] of paths) {
              if (segDist(x, y, x1, y1, x2, y2) <= 7) {
                const c = hex('#4fc3f7');
                col = [c[0], c[1], c[2], 255];
              }
            }
            for (const [nx, ny, r, h] of nodes) {
              if (Math.hypot(x - nx, y - ny) <= r) {
                const c = hex(h);
                col = [c[0], c[1], c[2], 255];
              }
            }
          }
          const a = col[3] / 255;
          acc[0] += col[0] * a;
          acc[1] += col[1] * a;
          acc[2] += col[2] * a;
          acc[3] += a;
        }
      }
      const n = S * S;
      const a = acc[3] / n;
      const i = (py * size + px) * 4;
      if (a > 0) {
        buf[i] = Math.round(acc[0] / acc[3]);
        buf[i + 1] = Math.round(acc[1] / acc[3]);
        buf[i + 2] = Math.round(acc[2] / acc[3]);
        buf[i + 3] = Math.round(a * 255);
      }
    }
  }
  return encodePNG(size, size, buf);
}

const outDir = new URL('../src-tauri/icons/', import.meta.url);
fs.mkdirSync(outDir, { recursive: true });
const png32 = render(32);
const png128 = render(128);
const png256 = render(256);
fs.writeFileSync(new URL('32x32.png', outDir), png32);
fs.writeFileSync(new URL('128x128.png', outDir), png128);
fs.writeFileSync(new URL('icon.png', outDir), png256);

const entries = [
  [32, png32],
  [256, png256],
];
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
let offset = 6 + 16 * entries.length;
const dirs = [];
const datas = [];
for (const [sz, png] of entries) {
  const d = Buffer.alloc(16);
  d[0] = sz === 256 ? 0 : sz;
  d[1] = sz === 256 ? 0 : sz;
  d[2] = 0;
  d[3] = 0;
  d.writeUInt16LE(1, 4);
  d.writeUInt16LE(32, 6);
  d.writeUInt32LE(png.length, 8);
  d.writeUInt32LE(offset, 12);
  offset += png.length;
  dirs.push(d);
  datas.push(png);
}
fs.writeFileSync(new URL('icon.ico', outDir), Buffer.concat([header, ...dirs, ...datas]));
console.log('icons generated: 32x32.png, 128x128.png, icon.png, icon.ico');
