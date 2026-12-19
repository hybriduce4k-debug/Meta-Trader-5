import type { TextStyle } from 'react-native';
import { useTradingStore } from '../store/useTradingStore';

export const fontFamily = {
  regular: 'RobotoCondensed_400Regular',
  bold: 'RobotoCondensed_700Bold',
} as const;

const light = {
  bg: '#FFFFFF', bg2: '#F8F9FA', border: '#E5E7EB', text: '#111827', muted: '#6B7280',
  accent: '#2196F3', up: '#2196F3', down: '#EF4444', grid: '#F3F4F6',
  bull: '#26A69A', bear: '#EF5350', warn: '#FEF3C7', danger: '#FEE2E2', overlay: 'rgba(0,0,0,0.4)',
};
const dark: typeof light = {
  bg: '#121417', bg2: '#1C1F24', border: '#2C313A', text: '#F3F4F6', muted: '#9CA3AF',
  accent: '#2979FF', up: '#2979FF', down: '#FF5252', grid: '#1F242D',
  bull: '#26A69A', bear: '#EF5350', warn: '#3F3314', danger: '#451A1A', overlay: 'rgba(0,0,0,0.6)',
};

export type Colors = typeof light;
export const useColors = (): Colors => (useTradingStore((s) => s.dark) ? dark : light);

/** Keeps digits from jittering as prices tick. */
export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };
