/** VTC6 开路电压参考表。项目将 3000 mV 设为 0%，相邻点之间线性插值。
 * https://github.com/derlucae98/US18650VTC6_OCV_SOC_Curve
 */
export const SOC_TABLE: [number, number][] = [
  [4175, 100],
  [4112,  95],
  [4091,  90],
  [4075,  85],
  [4037,  80],
  [3979,  75],
  [3923,  70],
  [3882,  65],
  [3839,  60],
  [3798,  55],
  [3753,  50],
  [3706,  45],
  [3661,  40],
  [3610,  35],
  [3559,  30],
  [3499,  25],
  [3414,  20],
  [3350,  15],
  [3268,  10],
  [3133,   5],
  [3000,   0],
];

export function preciseSoc(voltageMv: number): number {
  if (!Number.isFinite(voltageMv)) throw new Error('电池电压无效');
  if (voltageMv >= SOC_TABLE[0][0]) return SOC_TABLE[0][1];
  if (voltageMv <= SOC_TABLE[SOC_TABLE.length - 1][0]) return SOC_TABLE[SOC_TABLE.length - 1][1];

  for (let i = 0; i < SOC_TABLE.length - 1; i++) {
    const [vHi, sHi] = SOC_TABLE[i];
    const [vLo, sLo] = SOC_TABLE[i + 1];
    if (voltageMv <= vHi && voltageMv >= vLo) {
      const ratio = (voltageMv - vLo) / (vHi - vLo);
      return sLo + ratio * (sHi - sLo);
    }
  }
  throw new Error('电压参考表缺少区间');
}

export function voltageToSoc(voltageMv: number): number {
  return Math.round(preciseSoc(voltageMv));
}
