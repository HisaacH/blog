import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const encodings = new Map([['br', '.br'], ['gzip', '.gz']]);

export function isVersionedAsset(filename) {
  return /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|css)$/.test(filename);
}

export function assetEncodings(header) {
  const weights = new Map();
  for (const token of (header || '').split(',')) {
    const [encoding, ...parameters] = token.trim().toLowerCase().split(';');
    const quality = parameters.find((value) => /^\s*q\s*=/.test(value));
    const weight = quality === undefined ? 1 : Number(quality.split('=')[1]);
    if (Number.isFinite(weight) && weight >= 0 && weight <= 1) weights.set(encoding, weight);
  }

  const identity = weights.get('identity') || 0;
  return Array.from(encodings, ([encoding, suffix]) => ({
    encoding, suffix, weight: weights.get(encoding) ?? weights.get('*') ?? 0,
  }))
    .filter(({ weight }) => weight > 0 && weight >= identity)
    .sort((a, b) => b.weight - a.weight);
}

export async function compressVersionedAssets(dist) {
  const assets = join(dist, 'assets');
  const entries = await readdir(assets, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });

  for (const entry of entries) {
    if (!entry.isFile() || !isVersionedAsset(`assets/${entry.name}`)) continue;
    const filename = join(assets, entry.name);
    const original = await readFile(filename);
    if (original.length < 1024) continue;
    const [brotli, gzipped] = await Promise.all([
      compressBrotli(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }),
      compressGzip(original),
    ]);
    await Promise.all([
      brotli.length < original.length && writeFile(filename + '.br', brotli),
      gzipped.length < original.length && writeFile(filename + '.gz', gzipped),
    ]);
  }
}
