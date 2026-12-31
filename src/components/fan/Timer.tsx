import { useState } from 'react';
import { Timer as TimerIcon } from 'lucide-react';
import { MAX_TIMER_SECONDS } from '@gggxbbb/w96p-ble-sdk';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';
import { fmtTimer } from '../../lib/format';
import { Panel } from '../ui/Controls';

const presets = [[1800, '30 分钟'], [3600, '1 小时'], [7200, '2 小时'], [14400, '4 小时']] as const;

export function Timer() {
  const { timer, busy } = useBle();
  const remaining = useDeviceStore(s => s.timerRemainingSec);
  const [parts, setParts] = useState(['0', '30', '0']);
  const seconds = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  return <Panel title={<><TimerIcon />定时关机</>} extra={<strong>{remaining === undefined ? '—' : fmtTimer(remaining)}</strong>}>
    <div className="segments timer-presets">{presets.map(([sec, title]) =>
      <button key={sec} disabled={busy} onClick={() => void timer(sec)}>{title}</button>)}</div>
    <form className="timer-form" onSubmit={e => { e.preventDefault(); void timer(seconds); }}>
      {['时', '分', '秒'].map((name, i) => <label key={name}>
        <input type="number" min="0" max={i ? 59 : Math.floor(MAX_TIMER_SECONDS / 3600)}
          aria-label={'定时' + name} step="1" required value={parts[i]}
          onChange={e => setParts(parts.with(i, e.target.value))} />{name}
      </label>)}
      <button className="primary" disabled={busy || !seconds || seconds > MAX_TIMER_SECONDS}>设置</button>
    </form>
    {seconds > MAX_TIMER_SECONDS && <p className="error">最长可输入 18 小时 12 分 15 秒</p>}
    {!!remaining && <button className="quiet" disabled={busy} onClick={() => void timer(0)}>取消定时</button>}
  </Panel>;
}
