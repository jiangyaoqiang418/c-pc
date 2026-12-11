import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { missing, origin } from './catalog.mjs';
import { render } from './render.mjs';
import { sitemap } from './sitemap.mjs';

const template = await readFile('dist/index.html', 'utf8');
const routes = JSON.parse(await readFile('dist/routes.json', 'utf8'));
const spa = routes.map(path => new RegExp('^' + path.replace(/:\w+/g, '[^/]+') + '$'));
const shell = template.replace('</head>', '<meta data-seo name="robots" content="noindex,follow"></head>');

// 预热全站索引，避免首次抓取等待所有商品分页。
sitemap('/sitemap-index.xml').catch(error => console.error('站点地图预热失败', error.message));

createServer(async (req, res) => {
  function send(status, content, type = 'text/html', ttl = 0) {
    res.writeHead(status, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': ttl ? 'public, max-age=' + ttl : 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  }
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'Method Not Allowed', 'text/plain');
    if (!req.url.startsWith('/') || req.url.startsWith('//')) throw missing;
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (path === '/robots.txt' || path === '/llms.txt') {
      return send(200, await readFile('dist' + path), 'text/plain', 3600);
    }
    if (/^\/sitemap(?:-index|-static|-category(?:-\d+)?|-product-\d+)?\.xml$/.test(path)) {
      return send(200, await sitemap(path), 'application/xml', 300);
    }
    if (['/', '/category', '/product/list'].includes(path) || /^\/product\/[1-9]\d*$/.test(path)) {
      if (path === '/product/list' && url.searchParams.has('imageFileId')) return send(200, shell);
      return send(200, await render(template, url));
    }
    if (spa.some(pattern => pattern.test(path))) return send(200, shell);
    throw missing;
  } catch (error) {
    if (error !== missing) {
      console.error(error.message);
      res.setHeader('Retry-After', '60');
      return send(503, '商城暂时无法访问，请稍后重试。', 'text/plain');
    }
    send(404, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>页面不存在 | Umaomao</title><h1>页面不存在</h1><a href="/">返回首页</a></html>');
  }
}).listen(Number(process.env.PORT || 4178), '127.0.0.1');
