const api = process.env.ORDER_API || 'https://umaomao.com/api/order';
export const origin = 'https://umaomao.com';
export const missing = new Error('页面不存在');

export async function request(path, body) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(8000),
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  if (!response.ok) throw new Error('商城接口 HTTP ' + response.status);
  const result = await response.json();
  if (result.code === -1 && result.message === '商品不存在或已下架') throw missing;
  if (result.code !== 1 || !result.data) throw new Error('商城数据不可用');
  return result.data;
}

export async function categories() {
  const tree = await request('/categories/tree?onlyEnabled=true&onlyWithProduct=true');
  const flatten = nodes => nodes.flatMap(node => [node, ...flatten(node.children || [])]);
  return flatten(tree);
}

export function products(params = {}) {
  return request('/storefront/products/page', { pageNo: 1, pageSize: 24, ...params });
}

export function listPath(categoryId, page = 1) {
  const query = new URLSearchParams();
  if (categoryId) query.set('categoryId', categoryId);
  if (page > 1) query.set('page', page);
  return '/product/list' + (query.size ? '?' + query : '');
}

export function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
