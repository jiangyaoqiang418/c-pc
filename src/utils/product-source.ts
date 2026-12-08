export const productSourceOptions = ['天猫官方旗舰店', '京东自营', '淘宝', '拼多多', '品牌官网'];

/** 来源为商品文本；不截断、不创建字典项，清空显式回传 null。 */
export function normalizeProductSource(value?: string | null): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') throw new Error('商品来源格式不正确');
  const source = value.trim();
  if ([...source].length > 32) throw new Error('商品来源最多32个字符');
  return source || null;
}
