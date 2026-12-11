import { mkdir, access, writeFile, rename, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { products, origin } from './catalog.mjs';

const run = promisify(execFile);
const dir = 'dist/assets/catalog';
await mkdir(dir, { recursive: true });
await run('cwebp', ['-version']);

async function convert({ id, title, coverImage }) {
  if (!coverImage) return;
  const url = new URL(coverImage, origin);
  if (url.origin !== origin || !/^\/file\/ecommerce\/product\/\d+\/[a-f0-9]+\.(png|webp|jpe?g)$/i.test(url.pathname)) return;
  const slug = title.toLowerCase().match(/[a-z0-9]+/g)?.slice(0, 6).join('-').slice(0, 64) || 'product';
  const key = url.pathname.split('/').pop().split('.')[0];
  const base = dir + '/' + slug + '-' + key;
  const source = base + '.tmp';
  if (await access(base + '-960.webp').then(() => true, () => false)) return;
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('商品主图读取失败 ' + id);
  await writeFile(source, new Uint8Array(await response.arrayBuffer()));
  try {
    for (const width of [360, 960]) {
      const file = base + '-' + width + '.webp';
      await run('cwebp', ['-quiet', '-q', '82', '-resize', String(width), '0', source, '-o', file + '.tmp']);
      await rename(file + '.tmp', file);
    }
  } finally {
    await rm(source);
  }
}

for (let pageNo = 1; ; pageNo++) {
  const page = await products({ pageNo, pageSize: 100, sortBy: 'NEW' });
  for (const item of page.records) await convert(item);
  if (pageNo * Number(page.pageSize) >= Number(page.total)) break;
}
