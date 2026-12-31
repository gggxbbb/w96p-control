import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { buildCumulativeCurve } from '../../battery/curve';
import type { DeviceLearnData } from '../../battery/records';
import { Panel } from '../../components/ui/Controls';

export function Charts({ record }: { record: DeviceLearnData }) {
  const [charging, setCharging] = useState(false);
  const [count, setCount] = useState(20);
  const { dischargeTransitions, chargeTransitions, configuredCapacityMwh } = record;
  const rows = charging ? chargeTransitions : dischargeTransitions;
  const data = useMemo(() => {
    const reference = buildCumulativeCurve([], configuredCapacityMwh);
    const discharge = buildCumulativeCurve(dischargeTransitions, configuredCapacityMwh);
    const charge = buildCumulativeCurve(chargeTransitions, configuredCapacityMwh);
    return reference.map(({ voltageMv, remainingMwh }, i) => ({
      voltageMv, reference: Math.round(remainingMwh),
      discharge: dischargeTransitions.length ? Math.round(discharge[i].remainingMwh) : undefined,
      charge: chargeTransitions.length ? Math.round(charge[i].remainingMwh) : undefined,
    }));
  }, [dischargeTransitions, chargeTransitions, configuredCapacityMwh]);
  return <>
    <Panel title="累计能量" extra={<small>横轴 mV · 纵轴 mWh</small>}>
      <ResponsiveContainer width="100%" height={260} minWidth={0}>
        <LineChart data={data} margin={{ left: 0, right: 16, bottom: 8 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="voltageMv" tick={{ fontSize: 11 }} minTickGap={18} />
          <YAxis width={54} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ background: 'var(--paper)', borderColor: 'var(--edge)' }} />
          <Legend />
          <Line name="参考" dataKey="reference" dot={false} stroke="var(--subtle)" strokeDasharray="5 5" isAnimationActive={false} />
          {dischargeTransitions.length > 0 && <Line name="放电" dataKey="discharge" dot={false} stroke="var(--accent)" strokeWidth={2} isAnimationActive={false} />}
          {chargeTransitions.length > 0 && <Line name="充电" dataKey="charge" dot={false} stroke="#ce8540" strokeWidth={2} isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </Panel>
    <details className="panel">
      <summary>电压转移记录</summary>
      <div className="segments">{[false, true].map(value =>
        <button key={String(value)} aria-pressed={value === charging} onClick={() => { setCharging(value); setCount(20); }}>
          {value ? '充电 ' + chargeTransitions.length : '放电 ' + dischargeTransitions.length}
        </button>)}</div>
      <table><thead><tr><th>起点 mV</th><th>终点 mV</th><th>能量 mWh</th></tr></thead>
        <tbody>{rows.slice(-count).reverse().map((entry, i) =>
          <tr key={rows.length - i}><td>{entry.fromMv}</td><td>{entry.toMv}</td><td>{entry.mwh.toFixed(3)}</td></tr>)}</tbody>
      </table>
      {count < rows.length && <button onClick={() => setCount(count + 20)}>显示更多</button>}
    </details>
  </>;
}
