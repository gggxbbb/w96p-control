import { preciseSoc, SOC_TABLE } from './reference';
import type { TransitionEntry } from './records';

const min = SOC_TABLE.at(-1)![0];
const max = SOC_TABLE[0][0];
const span = max - min;
const reference = Array.from({ length: span + 1 }, (_, i) => preciseSoc(min + i) / 100);

/** 按区间端点累加测量值，每个毫伏取覆盖该区间的实测均值。 */
export function buildCumulativeCurve(transitions: TransitionEntry[], capacityMwh: number) {
  const count = new Int32Array(span + 1);
  const energy = new Float64Array(span + 1);
  for (const { fromMv, toMv, mwh } of transitions) {
    const lo = Math.max(min, Math.min(fromMv, toMv)) - min;
    const hi = Math.min(max, Math.max(fromMv, toMv)) - min;
    if (lo >= hi || mwh <= 0) continue;
    const rate = mwh / Math.abs(toMv - fromMv);
    count[lo]++;
    count[hi]--;
    energy[lo] += rate;
    energy[hi] -= rate;
  }
  let active = 0, rate = 0, remainingMwh = 0;
  const points = [{ voltageMv: min, remainingMwh, fromData: false }];
  for (let i = 0; i < span; i++) {
    active += count[i];
    rate += energy[i];
    remainingMwh += active > 0
      ? Math.max(0, rate / active)
      : (reference[i + 1] - reference[i]) * capacityMwh;
    points.push({ voltageMv: min + i + 1, remainingMwh, fromData: active > 0 });
  }
  return points;
}

export function estimateCharge(transitions: TransitionEntry[], capacity: number, voltageMv?: number) {
  if (!transitions.length) return;
  const curve = buildCumulativeCurve(transitions, capacity);
  const measured = curve.reduce((total, point) => total + Number(point.fromData), 0);
  if (!measured) return;
  const total = curve.at(-1)!.remainingMwh;
  const remaining = voltageMv === undefined ? undefined
    : curve[Math.max(0, Math.min(span, Math.round(voltageMv) - min))].remainingMwh;
  return {
    coverage: measured / span * 100,
    learnedCapacityMwh: Math.round(total),
    healthPct: Math.round(total / capacity * 100),
    remainingMwh: remaining === undefined ? undefined : Math.round(remaining),
    socPct: remaining === undefined ? undefined : Math.round(remaining / total * 100),
  };
}
