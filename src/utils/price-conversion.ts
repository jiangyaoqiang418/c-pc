import { exactTransactionAmount } from '@/components/wallet/decimal-amount';

const scale = 100000000n;
function units(text: string) {
  const value = exactTransactionAmount(text, true).value;
  if (value === undefined) return undefined;
  const [integer, fraction = ''] = value.split('.');
  return BigInt(integer) * scale + BigInt(fraction.padEnd(8, '0'));
}
function decimal(value: bigint, precision: number) {
  const base = 10n ** BigInt(precision);
  return `${value / base}.${(value % base).toString().padStart(precision, '0')}`;
}
export function convertCnyToUsdt(cny: string, rate: string) {
  const amount = units(cny), quote = units(rate);
  if (amount === undefined || !quote) return '';
  return exactTransactionAmount(decimal(amount * scale / quote, 8)).value || '';
}
export function convertUsdtToCny(usdt: string, rate: string) {
  const amount = units(usdt), quote = units(rate);
  if (amount === undefined || !quote) return '';
  return decimal((amount * quote * 100n + scale * scale / 2n) / (scale * scale), 2);
}
