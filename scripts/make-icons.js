// Draws the Easel mark and writes it as extension/icons/easel.svg plus the PNG
// sizes Chrome asks for. No dependencies: the shapes are a rounded square and
// four round-capped lines, rasterised here and packed with Node's own zlib.
// Run with `npm run icons` after changing the geometry below.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'extension', 'icons');

// Geometry on a 64-unit grid.
// Graphite, not blue: a white A-shape on a blue tile reads as the App Store icon.
const TILE = [0x2c, 0x2c, 0x2e];
const PALE = [0x8e, 0x8e, 0x93];
const WHITE = [0xff, 0xff, 0xff];
const RADIUS = 14;
const BACK_LEG = { from: [32, 37], to: [32, 51], width: 5, color: PALE };
const FRONT = [
  { from: [32, 13], to: [18, 52], width: 5.5, color: WHITE },
  { from: [32, 13], to: [46, 52], width: 5.5, color: WHITE },
  { from: [14, 37], to: [50, 37], width: 5.5, color: WHITE },
];

// `bold` thickens the lines and drops the back leg so the mark survives at toolbar size.
function strokes(bold) {
  if (!bold) return [BACK_LEG, ...FRONT];
  return FRONT.map((s) => ({ ...s, width: 7 }));
}

function svg() {
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  const line = (s) =>
    `  <path d="M${s.from.join(' ')} L${s.to.join(' ')}" stroke="${hex(s.color)}" stroke-width="${s.width}" stroke-linecap="round" fill="none"/>`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    `  <rect width="64" height="64" rx="${RADIUS}" fill="${hex(TILE)}"/>`,
    ...strokes(false).map(line),
    '</svg>',
    '',
  ].join('\n');
}

function insideTile(x, y) {
  const dx = Math.max(RADIUS - x, x - (64 - RADIUS), 0);
  const dy = Math.max(RADIUS - y, y - (64 - RADIUS), 0);
  return x >= 0 && x <= 64 && y >= 0 && y <= 64 && dx * dx + dy * dy <= RADIUS * RADIUS;
}

function onStroke(x, y, s) {
  const [ax, ay] = s.from;
  const [bx, by] = s.to;
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))) <= s.width / 2;
}

// `pad` is transparent margin in pixels around the tile.
function raster(size, { bold = false, pad = 0 } = {}) {
  const SUB = 8;
  const list = strokes(bold);
  const scale = 64 / (size - 2 * pad);
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const x = (px + (sx + 0.5) / SUB - pad) * scale;
          const y = (py + (sy + 0.5) / SUB - pad) * scale;
          if (!insideTile(x, y)) continue;
          let color = TILE;
          for (const s of list) if (onStroke(x, y, s)) color = s.color;
          r += color[0]; g += color[1]; b += color[2]; a += 1;
        }
      }
      const i = (py * size + px) * 4;
      if (a) { rgba[i] = Math.round(r / a); rgba[i + 1] = Math.round(g / a); rgba[i + 2] = Math.round(b / a); }
      rgba[i + 3] = Math.round((a / (SUB * SUB)) * 255);
    }
  }
  return rgba;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
function png(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

if (require.main === module) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'easel.svg'), svg());
  const sizes = [
    [16, { bold: true }],
    [32, {}],
    [48, {}],
    [128, { pad: 8 }], // Chrome's store and extensions page expect some margin at this size
  ];
  for (const [size, options] of sizes) {
    fs.writeFileSync(path.join(OUT, `icon-${size}.png`), png(size, raster(size, options)));
  }
  console.log(`Wrote easel.svg and ${sizes.map(([s]) => `icon-${s}.png`).join(', ')} to ${OUT}`);
}

module.exports = { svg, raster, png };
