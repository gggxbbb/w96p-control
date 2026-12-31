import type { OpRecord } from '@gggxbbb/w96p-ble-sdk';
import { Panel } from '../../components/ui/Controls';
import { Readings } from '../../components/ui/Readings';
import { BUCKETS, useBleMetrics } from '../../stores/bleMetrics';

const names = { idle: '空闲', write: '写入', read: '读取', poll: '轮询' };
function mean(ops: OpRecord[]) {
  return ops.length ? (ops.reduce((sum, op) => sum + op.duration, 0) / ops.length).toFixed(1) + ' ms' : '—';
}

export default function Debug() {
  const { ops, latest, total, latencyBuckets, schedulerState, reset } = useBleMetrics();
  const measured = ops.filter(op => !op.error).sort((a, b) => a.duration - b.duration);
  const quantile = (p: number) => measured.length ? measured[Math.ceil(measured.length * p) - 1].duration.toFixed(1) + ' ms' : '—';
  const max = Math.max(1, ...latencyBuckets);
  return <div className="column">
    <div className="columns">
      <Panel title="操作统计" extra={<button onClick={reset}>重置统计</button>}>
        <Readings items={[
          ['写入', total.writes], ['读取', total.reads], ['轮询', total.polls], ['错误', total.errors],
          ['平均写入', mean(measured.filter(op => op.type === 'write'))],
          ['平均读取', mean(measured.filter(op => op.type !== 'write'))],
          ['P95', quantile(.95)], ['P99', quantile(.99)],
        ]} />
        <small>平均值和百分位数使用最近 200 条操作中的成功记录。</small>
      </Panel>
      <Panel title="延迟分布" extra="毫秒">
        {latencyBuckets.map((count, i) => <div key={i} className="latency">
          <span>{i === 0 ? '＜10' : i === BUCKETS.length - 1 ? '≥1000' : BUCKETS[i - 1] + '–' + BUCKETS[i]}</span>
          <progress max={max} value={count} aria-label={'延迟区间 ' + (i + 1)} /><span>{count}</span>
        </div>)}
      </Panel>
    </div>
    <Panel title="调度器" extra={names[schedulerState]}>
      <Readings items={[['等待写入', latest?.write], ['等待读取', latest?.read], ['等待轮询', latest?.poll]]} />
    </Panel>
    <Panel title="最近操作" extra={ops.length + ' 条'}>
      {ops.length ? <table><thead><tr><th>操作</th><th>特征</th><th>字节</th><th>耗时 ms</th></tr></thead>
        {ops.toReversed().map((op, i) => <tbody key={op.ts + '-' + i}>
          <tr><td>{names[op.type]}</td><td><code>{op.charId.toUpperCase()}</code></td>
            <td>{op.size}</td><td>{op.duration.toFixed(1)}</td></tr>
          {op.error && <tr><td colSpan={4} className="error">{op.error}</td></tr>}
        </tbody>)}
      </table> : <p>还没有蓝牙操作记录。</p>}
    </Panel>
  </div>;
}
