import type { Candle } from '@/lib/deriv';

const PARABOLIC_SAR_STEP = 0.009;
const PARABOLIC_SAR_MAXIMUM = 0.002;

/** Parabolic SAR used by the live chart and the signal-card trend analysis. */
export function calculateParabolicSar(source: Candle[]): Array<number | null> {
  const result: Array<number | null> = Array(source.length).fill(null);
  if (source.length < 3) return result;
  let rising = source[1].close >= source[0].close;
  let sar = rising ? Math.min(source[0].low, source[1].low) : Math.max(source[0].high, source[1].high);
  let extreme = rising ? Math.max(source[0].high, source[1].high) : Math.min(source[0].low, source[1].low);
  // The requested maximum is below the existing step, so cap the initial AF too.
  let acceleration = Math.min(PARABOLIC_SAR_STEP, PARABOLIC_SAR_MAXIMUM);
  for (let index = 2; index < source.length; index += 1) {
    sar += acceleration * (extreme - sar);
    if (rising) {
      sar = Math.min(sar, source[index - 1].low, source[index - 2].low);
      if (source[index].low < sar) {
        rising = false; sar = extreme; extreme = source[index].low; acceleration = Math.min(PARABOLIC_SAR_STEP, PARABOLIC_SAR_MAXIMUM);
      } else if (source[index].high > extreme) {
        extreme = source[index].high; acceleration = Math.min(PARABOLIC_SAR_MAXIMUM, acceleration + PARABOLIC_SAR_STEP);
      }
    } else {
      sar = Math.max(sar, source[index - 1].high, source[index - 2].high);
      if (source[index].high > sar) {
        rising = true; sar = extreme; extreme = source[index].high; acceleration = Math.min(PARABOLIC_SAR_STEP, PARABOLIC_SAR_MAXIMUM);
      } else if (source[index].low < extreme) {
        extreme = source[index].low; acceleration = Math.min(PARABOLIC_SAR_MAXIMUM, acceleration + PARABOLIC_SAR_STEP);
      }
    }
    result[index] = Number.isFinite(sar) ? sar : null;
  }
  return result;
}
