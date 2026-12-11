import { stat } from 'node:fs/promises';
import { categories, escape, listPath, missing, origin, request } from './catalog.mjs';

const size = 40000;
const day = time => new Date(Number(time)).toISOString().slice(0, 10);
const entry = (path, date, tag = 'url') =>
  `<${tag}><loc>${origin}${escape(path)}</loc><lastmod>${date}</lastmod></${tag}>`;
const xml = (entries, tag = 'urlset') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${tag} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('\n')}</${tag}>`;

async function build() {
  const nodes = await categories();
  const dates = new Map();
  const items = new Map();
  let latest = 0;
  for (let pageNo = 1; ; pageNo++) {
    const page = await request('/storefront/new-arrivals/page', { pageNo, pageSize: 500 });
    for (const item of page.records) {
      const time = Number(item.updatedAt || item.createdAt);
      latest = Math.max(latest, time);
      items.set(item.id, entry('/product/' + item.id, day(time)));
      for (const category of item.categories || []) {
        dates.set(category.id, Math.max(dates.get(category.id) || 0, time));
      }
    }
    if (pageNo * Number(page.pageSize) >= Number(page.total)) break;
    if (!page.records.length) throw new Error('商品分页不完整');
  }
  const modified = day(latest || (await stat('dist/index.html')).mtimeMs);
  const files = new Map();
  const index = [];
  function add(path, rows) {
    files.set(path, xml(rows));
    index.push(entry(path, modified, 'sitemap'));
  }
  const core = ['/', '/category', listPath()].map(path => entry(path, modified));
  add('/sitemap-static.xml', core);
  const links = nodes.map(node => entry(listPath(node.id), dates.has(node.id) ? day(dates.get(node.id)) : modified));
  for (let i = 0; i < links.length; i += size) {
    add(i ? '/sitemap-category-' + (i / size + 1) + '.xml' : '/sitemap-category.xml', links.slice(i, i + size));
  }
  const rows = [...items.values()];
  for (let i = 0; i < rows.length; i += size) {
    add('/sitemap-product-' + (i / size + 1) + '.xml', rows.slice(i, i + size));
  }
  files.set('/sitemap-index.xml', xml(index, 'sitemapindex'));
  files.set('/sitemap.xml', rows.length + links.length + 3 <= 50000
    ? xml([...core, ...links, ...rows])
    : files.get('/sitemap-index.xml'));
  return files;
}

let snapshot;
let expires = 0;
let pending;
export async function sitemap(path) {
  if (Date.now() >= expires) {
    pending ??= build().then(files => {
      snapshot = files;
      expires = Date.now() + 600000;
    }).catch(error => {
      if (snapshot) expires = Date.now() + 60000;
      throw error;
    }).finally(() => { pending = undefined; });
    if (!snapshot) await pending;
    else pending.catch(error => console.error('站点地图刷新失败', error.message));
  }
  const file = snapshot.get(path);
  if (!file) throw missing;
  return file;
}
