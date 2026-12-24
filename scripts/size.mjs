import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT = 25_000;
const size = gzipSync(readFileSync('dist/because.js'), { level: 9 }).length;
console.log(`dist/because.js is ${(size / 1000).toFixed(1)} kB gzipped (limit ${LIMIT / 1000} kB)`);
if (size > LIMIT) process.exit(1);
