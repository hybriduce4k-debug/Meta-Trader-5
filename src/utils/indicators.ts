import type { Candle } from '../types';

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

export function bollinger(values: number[], period = 20, deviations = 2) {
  const middle = sma(values, period);
  const upper: (number | null)[] = [];
  const lower: (number | null)[] = [];
  for (let i = 0; i < values.length; i += 1) {
    if (i < period - 1) {
      upper.push(null);
      lower.push(null);
      continue;
    }
    const window = values.slice(i - period + 1, i + 1);
    const mean = middle[i]!;
    const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const width = Math.sqrt(variance) * deviations;
    upper.push(mean + width);
    lower.push(mean - width);
  }
  return { upper, middle, lower };
}

export function rsi(values: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = Array(values.length).fill(null);
  if (values.length <= period) return result;

  let averageGain = 0;
  let averageLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    averageGain += Math.max(change, 0);
    averageLoss += Math.max(-change, 0);
  }
  averageGain /= period;
  averageLoss /= period;

  const value = () => averageLoss === 0
    ? averageGain === 0 ? 50 : 100
    : 100 - 100 / (1 + averageGain / averageLoss);
  result[period] = value();
  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
    result[i] = value();
  }
  return result;
}

export function macd(values: number[], fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const fast = ema(values, fastPeriod);
  const slow = ema(values, slowPeriod);
  const line = values.map((_, i) => fast[i] !== null && slow[i] !== null ? fast[i]! - slow[i]! : null);
  const firstLineIndex = line.findIndex((value) => value !== null);
  if (firstLineIndex < 0) {
    return {
      line,
      signal: Array(values.length).fill(null) as (number | null)[],
      histogram: Array(values.length).fill(null) as (number | null)[],
    };
  }
  const compactLine = line.slice(firstLineIndex).map((value) => value!);
  const compactSignal = ema(compactLine, signalPeriod);
  const signal: (number | null)[] = Array(values.length).fill(null);
  compactSignal.forEach((value, i) => { signal[firstLineIndex + i] = value; });
  const histogram = line.map((value, i) => value !== null && signal[i] !== null ? value - signal[i]! : null);
  return { line, signal, histogram };
}

export function atr(candles: Candle[], period = 14): (number | null)[] {
  const result: (number | null)[] = Array(candles.length).fill(null);
  if (candles.length <= period) return result;

  const ranges = candles.slice(1).map((candle, index) => {
    const previousClose = candles[index].close;
    return Math.max(candle.high - candle.low, Math.abs(candle.high - previousClose), Math.abs(candle.low - previousClose));
  });
  let average = ranges.slice(0, period).reduce((sum, range) => sum + range, 0) / period;
  result[period] = average;
  for (let i = period + 1; i < candles.length; i += 1) {
    average = (average * (period - 1) + ranges[i - 1]) / period;
    result[i] = average;
  }
  return result;
}
