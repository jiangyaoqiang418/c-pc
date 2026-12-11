import { readdir } from 'node:fs/promises';
import { categories, escape as e, listPath, missing, origin, products, request } from './catalog.mjs';

const policies = {
  SEVEN_DAY_NO_REASON: '7 天无理由退货', NONE: '不提供售后服务',
  SHOP_WARRANTY: '店铺保修', NATIONAL_WARRANTY: '全国联保'
};
const logo = origin + '/favicon.svg';
const price = value => String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
const fee = value => value == null ? '待确认' : price(value) + ' USDT';
const link = (path, name) => `<a href="${e(path)}">${e(name)}</a>`;
const categoryLinks = nodes => nodes.map(node => link(listPath(node.id), node.name + '精选')).join(' · ');
function imageUrl(value) {
  if (!value) return;
  const url = new URL(value, origin);
  if (url.protocol === 'https:') return url.href;
}

const variants = new Map();
const files = await readdir('dist/assets/catalog').catch(error => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
for (const file of files) {
  const match = file.match(/-([a-f0-9]+)-960\.webp$/);
  if (match) variants.set(match[1], '/assets/catalog/' + file.slice(0, -9));
}

function image(url, alt, first) {
  if (!url) return '';
  const key = new URL(url).pathname.split('/').pop().split('.')[0];
  const base = variants.get(key);
  const sources = base ? ` srcset="${e(base)}-360.webp 360w, ${e(base)}-960.webp 960w" sizes="(max-width: 480px) 90vw, 420px"` : '';
  return `<img src="${e(url)}"${sources} alt="${e(alt)}" ${first ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
}

function cards(items, priority = true) {
  return '<ul>' + items.map((item, index) => `<li><a href="/product/${e(item.id)}">
    ${image(imageUrl(item.coverImage), item.title + ' 商品图', priority && index === 0)}
    ${e(item.title)}</a><p>${e(price(item.price))} USDT</p></li>`).join('') + '</ul>';
}

function page(template, { path, title, description, keywords, body, crumbs, graph = [], cover, noindex }) {
  const url = origin + path;
  const trail = [['/', '首页'], ...crumbs];
  if (crumbs.length) graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([href, name], i) => ({
      '@type': 'ListItem', position: i + 1, name, item: origin + href
    }))
  });
  const head = `<title>${e(title)}</title>
    <meta data-seo name="description" content="${e(description.slice(0, 150))}">
    <meta data-seo name="keywords" content="${e(keywords)}">
    <meta data-seo name="robots" content="${noindex ? 'noindex,follow' : 'index,follow'}">
    <link data-seo rel="canonical" href="${e(url)}">
    <meta data-seo property="og:type" content="${path.startsWith('/product/') && !path.startsWith('/product/list') ? 'product' : 'website'}">
    <meta data-seo property="og:site_name" content="Umaomao">
    <meta data-seo property="og:title" content="${e(title)}">
    <meta data-seo property="og:description" content="${e(description.slice(0, 150))}">
    <meta data-seo property="og:url" content="${e(url)}">
    <meta data-seo property="og:image" content="${e(cover || logo)}">
    <meta data-seo name="twitter:card" content="summary_large_image">
    <script data-seo type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')}</script>`;
  const nav = trail.map(([href, name]) => link(href, name)).join(' / ');
  const content = `<main class="catalog-html"><nav aria-label="当前位置">${nav}</nav>${body}</main>`;
  return template.replace(/<title>.*?<\/title>/, () => head)
    .replace('<div id="app"></div>', () => `<div id="app">${content}</div>`);
}

async function detail(template, id, noindex) {
  if (id.length > 19 || BigInt(id) > 9223372036854775807n) throw missing;
  const p = await request('/storefront/product/detail?id=' + id);
  if (p.status !== 'ON_SALE' || p.id !== id) throw missing;
  const [reviews, related] = await Promise.all([
    request('/storefront/reviews/summary?productId=' + id).catch(() => null),
    products({ categoryId: p.categoryId, pageSize: 5 }).catch(() => null)
  ]);
  const path = '/product/' + id;
  const images = p.images.map(imageUrl).filter(Boolean);
  const specs = p.hasSku ? p.skus.filter(s => s.enabled).map(s => ({
    ...s, label: s.specs.map(v => v.name + ' ' + v.value).join(' / ')
  })) : [{ id, label: '标准规格', price: p.price, stock: p.stock }];
  const offers = specs.map(s => ({
    '@type': 'Offer', sku: s.id, name: s.label, url: origin + path, price: price(s.price),
    priceCurrency: 'USDT', availability: 'https://schema.org/' + (s.stock > 0 ? 'InStock' : 'OutOfStock'),
    seller: p.sellerName ? { '@type': 'Organization', name: p.sellerName } : undefined
  }));
  const summary = (p.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const attributes = p.parameters.map(v => v.name + ' ' + v.value).join('，');
  const description = `${p.title}，${price(p.price)} USDT${p.hasSku ? '起' : ''}。${summary || attributes || '所属分类为' + p.categoryName + '，由' + (p.sellerName || '商品买手') + '提供。'}`;
  const rating = reviews?.totalCount > 0 && reviews.averageScore > 0 && reviews.averageScore <= 5
    ? { '@type': 'AggregateRating', ratingValue: reviews.averageScore, reviewCount: reviews.totalCount } : undefined;
  const product = {
    '@type': 'Product', name: p.title, description, image: images, sku: id, category: p.categoryName,
    brand: p.brand ? { '@type': 'Brand', name: p.brand.name } : undefined,
    offers, aggregateRating: rating
  };
  const questions = [
    ['如何配送？', `${p.overseasClearance ? '海外直邮' : '普通配送'}，运费 ${fee(p.shippingFee)}，税费 ${fee(p.taxFee)}。到货时间以物流信息为准。`],
    ['支持哪些售后服务？', (policies[p.afterSaleType] || '请向卖家确认售后政策') + '。' + (p.overseasClearance ? '海外直邮商品过关后不可退货退款。' : '')]
  ];
  const faq = { '@type': 'FAQPage', mainEntity: questions.map(([name, text]) =>
    ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) };
  const others = related?.records.filter(item => item.id !== id).slice(0, 4) || [];
  const body = `<h1>${e(p.title)}</h1><p>${e(description)}</p>
    ${image(images[0], p.title + ' ' + (p.parameters[0]?.value || p.categoryName) + ' 主图', true)}
    <p>卖家：${e(p.sellerName || '商品买手')}${rating ? ' · ' + e(rating.ratingValue) + ' 分（' + e(rating.reviewCount) + ' 条评价）' : ''}</p>
    <table><caption>商品规格</caption><thead><tr><th>规格</th><th>价格（USDT）</th><th>库存</th></tr></thead>
    <tbody>${specs.map(s => `<tr><th>${e(s.label)}</th><td>${e(price(s.price))}</td><td>${e(s.stock)} 件</td></tr>`).join('')}</tbody></table>
    <dl>${p.parameters.map(v => `<dt>${e(v.name)}</dt><dd>${e(v.value)}</dd>`).join('')}</dl>
    ${questions.map(([q, a]) => `<h2>${q}</h2><p>${e(a)}</p>`).join('')}
    <p>${categoryLinks(p.categories)}</p>${others.length ? '<h2>同类商品</h2>' + cards(others, false) : ''}`;
  return page(template, { path, title: `${p.title} - ${p.categoryName} | Umaomao · ${id}`,
    keywords: [p.title, p.categoryName, p.brand?.name, 'Umaomao'].filter(Boolean).join(','),
    description, body, cover: images[0], graph: [product, faq], noindex,
    crumbs: [[listPath(p.categoryId), p.categoryName], [path, p.title]] });
}

export async function render(template, { pathname, searchParams: query }) {
  const list = pathname === '/product/list';
  const noindex = [...query.keys()].some(key => !(list && ['categoryId', 'page'].includes(key)));
  const match = pathname.match(/^\/product\/([1-9]\d*)$/);
  if (match) return detail(template, match[1], noindex);
  const nodes = await categories();
  if (pathname === '/') {
    const { records } = await products({ pageSize: 12 });
    const org = { '@type': 'Organization', '@id': origin + '/#organization', name: 'Umaomao', url: origin + '/', logo };
    const site = { '@type': 'WebSite', name: 'Umaomao', url: origin + '/', inLanguage: 'zh-CN',
      publisher: { '@id': org['@id'] }, potentialAction: { '@type': 'SearchAction',
        target: origin + '/product/list?keyword={search_term_string}', 'query-input': 'required name=search_term_string' } };
    return page(template, { path: '/', title: 'Umaomao · 精选全球好物', description: '浏览 Umaomao 全球买手精选商品，按分类查看价格、规格和库存。',
      keywords: 'Umaomao,全球好物,跨境购物', crumbs: [], graph: [org, site], noindex,
      body: `<h1>Umaomao 精选全球好物</h1>${link('/category', '全部分类')} · ${categoryLinks(nodes)}${cards(records)}${link(listPath(), '浏览全部在售商品')}` });
  }
  if (pathname === '/category') {
    return page(template, { path: pathname, title: '全部商品分类 | Umaomao', keywords: nodes.map(n => n.name).join(','),
      description: '按分类浏览 Umaomao 在售商品：' + nodes.map(n => n.name).join('、'), noindex,
      crumbs: [[pathname, '全部分类']], body: '<h1>全部商品分类</h1>' + categoryLinks(nodes) });
  }
  const id = query.get('categoryId');
  const category = nodes.find(n => n.id === id);
  const number = Number(query.get('page') ?? 1);
  if ((id && !category) || !Number.isSafeInteger(number) || number < 1 || number > 2147483647) throw missing;
  const name = category?.name || '全部商品';
  const path = listPath(id, number);
  const params = { categoryId: id || undefined, pageNo: number };
  for (const key of ['keyword', 'brandId', 'minPrice', 'maxPrice']) {
    if (query.get(key)) params[key] = query.get(key);
  }
  if (query.get('overseas') === '1') params.overseasClearance = true;
  const service = { '7day-no-reason': 'SEVEN_DAY_NO_REASON', 'shop-warranty': 'SHOP_WARRANTY', 'national-warranty': 'NATIONAL_WARRANTY', none: 'NONE' };
  if (Object.hasOwn(service, query.get('aftersaleType'))) params.afterSaleType = service[query.get('aftersaleType')];
  if (['DEFAULT', 'NEW', 'SALES', 'PRICE_ASC', 'PRICE_DESC'].includes(query.get('sort'))) params.sortBy = query.get('sort');
  const { records, total } = await products(params);
  if (number > 1 && !records.length) throw missing;
  const heading = name + '精选' + (number > 1 ? ' · 第 ' + number + ' 页' : '');
  function pageLink(target) {
    const next = new URLSearchParams(query);
    if (target === 1) next.delete('page');
    else next.set('page', String(target));
    return link(pathname + (next.size ? '?' + next : ''), name + (target > number ? '下一页' : '上一页'));
  }
  const pager = [number > 1 && pageLink(number - 1), number * 24 < total && pageLink(number + 1)].filter(Boolean).join(' · ');
  return page(template, { path, title: heading + ' - ' + total + ' 款在售 | Umaomao', noindex,
    description: `Umaomao ${heading}，共 ${total} 款在售。查看商品价格、规格和售后信息。`, keywords: name + ',Umaomao',
    crumbs: [['/category', '全部分类'], [path, heading]],
    body: `<h1>${e(heading)}</h1><p>共 ${e(total)} 款在售</p>${cards(records)}${pager}` });
}
