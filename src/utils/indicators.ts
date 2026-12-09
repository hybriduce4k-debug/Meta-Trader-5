export function sma(values: number[], period: number): (number | null)[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= period) sum -= values[i - period];
    return i >= period - 1 ? sum / period : null;
  });
}

/** Seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  let prev: number | null = null;
  let sum = 0;
  return values.map((v, i) => {
    if (i < period) {
      sum += v;
      if (i === period - 1) prev = sum / period;
    } else {
      prev = v * k + (prev as number) * (1 - k);
    }
    return prev;
  });
}
