import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c ^ buf[i]) & 0xff;
    c = (crcTable[(c ^ (c >>> 8)) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function encodePng(size: number, from: string, to: string, cornerRadius: number): Buffer {
  const [fr, fg, fb] = hexToRgb(from);
  const [tr, tg, tb] = hexToRgb(to);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    const t = size <= 1 ? 0 : y / (size - 1);
    for (let x = 0; x < size; x++) {
      const i = rowStart + 1 + x * 4;
      const cx = Math.max(cornerRadius, Math.min(x, size - cornerRadius));
      const cy = Math.max(cornerRadius, Math.min(y, size - cornerRadius));
      const dx = x - cx;
      const dy = y - cy;
      const inside =
        dx * dx + dy * dy <= cornerRadius * cornerRadius || x <= cornerRadius || y <= cornerRadius || x >= size - cornerRadius || y >= size - cornerRadius;
      const r = Math.round(fr + (tr - fr) * t);
      const g = Math.round(fg + (tg - fg) * t);
      const b = Math.round(fb + (tb - fb) * t);
      raw[i] = inside ? r : 0;
      raw[i + 1] = inside ? g : 0;
      raw[i + 2] = inside ? b : 0;
      raw[i + 3] = inside ? 255 : 0;
    }
  }

  const idat = deflateSync(raw);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = (p: string, buf: Buffer) => {
  writeFileSync(p, buf);
  console.log('wrote', p, buf.length, 'bytes');
};

mkdirSync('public/icons', { recursive: true });
const GRAD_FROM = '#4338ca';
const GRAD_TO = '#7c3aed';

out('public/icons/icon-192.png', encodePng(192, GRAD_FROM, GRAD_TO, 192 * 0.22));
out('public/icons/icon-512.png', encodePng(512, GRAD_FROM, GRAD_TO, 512 * 0.22));
out('public/icons/icon-512-maskable.png', encodePng(512, GRAD_FROM, GRAD_TO, 0));
out('public/icons/apple-touch-icon.png', encodePng(180, GRAD_FROM, GRAD_TO, 0));
out('public/favicon.png', encodePng(192, GRAD_FROM, GRAD_TO, 0));
