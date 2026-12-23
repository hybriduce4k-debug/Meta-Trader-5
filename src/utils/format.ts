import { MAX_STARTING_BALANCE, MIN_STARTING_BALANCE } from './instruments';

const pad = (n: number) => String(n).padStart(2, '0');

export const formatTime = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const formatDateTime = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${formatTime(t)}`;
};

export const formatChartTime = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 1234567.5 -> "1 234 567.50" (MT5 uses spaces as thousands separators). */
export function formatMoney(value: number) {
  const [int, dec] = Math.abs(value).toFixed(2).split('.');
  const sign = value < 0 && Number(value.toFixed(2)) !== 0 ? '-' : '';
  return `${sign}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${dec}`;
}

/**
 * Split-digit price. Forex (3 or 5 digits): lead + 2 big pips + pipette.
 * 2-digit instruments: lead + 2 big digits, no pipette.
 */
export function splitPrice(price: number, digits: number) {
  const text = price.toFixed(digits);
  const hasPipette = digits === 3 || digits === 5;
  const body = hasPipette ? text.slice(0, -1) : text;
  let start = body.length;
  let count = 0;
  while (start > 0 && count < 2) {
    start -= 1;
    if (body[start] !== '.') count += 1;
  }
  return { lead: body.slice(0, start), big: body.slice(start), pipette: hasPipette ? text.slice(-1) : '' };
}

/** Parses user input; empty or invalid gives undefined. */
export function parseNumber(text: string) {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
}

export function parseStartingBalance(text: string) {
  const normalized = text.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return undefined;
  const amount = Number(normalized);
  if (amount < MIN_STARTING_BALANCE || amount > MAX_STARTING_BALANCE) return undefined;
  return Math.round(amount * 100) / 100;
}
