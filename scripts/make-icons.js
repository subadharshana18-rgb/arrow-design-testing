const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, paint) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = paint(x, y, size);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function arrowIcon(x, y, size, mono) {
  const cream = mono ? [0, 0, 0, 0] : [243, 237, 228, 255];
  const ink = mono ? [0, 0, 0, 255] : [28, 25, 23, 255];
  const nx = x / size;
  const ny = y / size;
  const onShaft = ny > 0.42 && ny < 0.58 && nx > 0.16 && nx < 0.62;
  const onHead = nx >= 0.5 && nx <= 0.84 && Math.abs(ny - 0.5) <= (0.84 - nx) * 0.85;
  return onShaft || onHead ? ink : cream;
}

const dir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'icon.png'), png(512, (x, y, size) => arrowIcon(x, y, size, false)));
fs.writeFileSync(path.join(dir, 'favicon.png'), png(48, (x, y, size) => arrowIcon(x, y, size, false)));
fs.writeFileSync(path.join(dir, 'android-icon-foreground.png'), png(512, (x, y, size) => arrowIcon(x, y, size, false)));
fs.writeFileSync(path.join(dir, 'android-icon-monochrome.png'), png(512, (x, y, size) => arrowIcon(x, y, size, true)));
fs.writeFileSync(path.join(dir, 'android-icon-background.png'), png(512, () => [243, 237, 228, 255]));
