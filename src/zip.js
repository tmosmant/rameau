// Just enough ZIP to export a tree with its photos and read it back (GEDZIP layout: gedcom.ged + files).

import { t } from './i18n.js';

const table = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export const isZip = bytes => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** Builds an archive from [{ path, bytes }]. Photos and PDFs are already compressed: files are stored as they are. */
export function writeZip(entries) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { path, bytes } of entries) {
    const name = new TextEncoder().encode(path);
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); // Version needed.
    common.setUint16(2, 0x0800, true); // UTF-8 names.
    common.setUint16(8, 0x21, true); // 1 January 1980, the earliest date of the format.
    common.setUint32(10, crc32(bytes), true);
    common.setUint32(14, bytes.length, true);
    common.setUint32(18, bytes.length, true);
    common.setUint16(22, name.length, true);
    const shared = new Uint8Array(common.buffer);
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), shared, name, bytes);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    directory.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), shared, new Uint8Array(tail.buffer), name);
    offset += 30 + name.length + bytes.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

const broken = () => new Error(t`Cette archive ZIP est abîmée ou utilise un format non pris en charge.`);

/** Lists an archive as [{ path, size, read() }]; files are only decompressed when read. */
export function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  const entries = [];
  let at = view.getUint32(end + 16, true);
  try {
    for (let count = view.getUint16(end + 10, true); count > 0; count--) {
      if (view.getUint32(at, true) !== 0x02014b50) throw broken();
      const method = view.getUint16(at + 10, true);
      const packed = view.getUint32(at + 20, true);
      const size = view.getUint32(at + 24, true);
      const nameLength = view.getUint16(at + 28, true);
      const local = view.getUint32(at + 42, true);
      const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (path.endsWith('/')) continue;
      entries.push({
        path, size,
        async read() {
          if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw broken();
          const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
          if (start + packed > bytes.length) throw broken();
          const content = bytes.subarray(start, start + packed);
          if (method === 0 && packed === size) return content;
          if (method !== 8) throw broken();
          const stream = new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          const reader = stream.getReader();
          const output = new Uint8Array(size);
          let offset = 0;
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              if (offset + value.length > size) throw broken();
              output.set(value, offset);
              offset += value.length;
            }
            if (offset !== size) throw broken();
            return output;
          } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
          }
        },
      });
    }
  } catch {
    throw broken();
  }
  return entries;
}
