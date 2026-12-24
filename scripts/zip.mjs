import { deflateRawSync } from 'node:zlib';

const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (data) => {
  let c = 0xffffffff;
  for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const numbers = (...pairs) => Buffer.concat(pairs.map(([size, value]) => {
  const b = Buffer.alloc(size);
  b.writeUIntLE(value, 0, size);
  return b;
}));

/** A zip file from [name, data] pairs. The same input always gives the same bytes. */
export function zip(files) {
  const bodies = [], list = [];
  let at = 0;
  for (const [name, data] of files) {
    const path = Buffer.from(name), packed = deflateRawSync(data, { level: 9 });
    // Version 2.0, UTF-8 names, deflate, 1 January 2026.
    const common = numbers([2, 20], [2, 0x800], [2, 8], [2, 0], [2, 0x5c21], [4, crc32(data)], [4, packed.length], [4, data.length], [2, path.length], [2, 0]);
    bodies.push(numbers([4, 0x04034b50]), common, path, packed);
    list.push(numbers([4, 0x02014b50], [2, 20]), common, numbers([2, 0], [2, 0], [2, 0], [4, 0], [4, at]), path);
    at += 30 + path.length + packed.length;
  }
  const index = Buffer.concat(list);
  return Buffer.concat([...bodies, index, numbers([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, index.length], [4, at], [2, 0])]);
}
