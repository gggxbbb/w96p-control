import { Battery, ChevronRight, Power } from 'lucide-react';
import { Link } from 'react-router-dom';
import { navigation } from '../../app/routes';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';
import { fanMode, powerReadings } from '../../lib/readings';
import { NatureSwitch } from './NatureSwitch';
import { SpeedControl } from './SpeedControl';
import { Timer } from './Timer';

export function Daily() {
  const { gear, speed, busy } = useBle();
  const caps = useDeviceStore(s => s.capabilities);
  const fanSpeed = useDeviceStore(s => s.fanSpeed);
  const calibration = useDeviceStore(s => s.speedCalib);
  const mode = useDeviceStore(s => fanMode(s).label);
  const running = useDeviceStore(s => fanMode(s).running);
  const level = useDeviceStore(s => fanMode(s).level);
  const battery = useDeviceStore(s => s.battery);
  const { reportedPct, pct } = powerReadings({ battery });
  return <div className="columns daily">
    <section className="panel fan-control">
      <div className="fan-display">
        <div>
          <p>{mode}</p>
          <div className="speed-value">{fanSpeed ?? '—'}<span>%</span></div>
        </div>
        {caps?.gear && <button className={'power-button' + (running ? ' active' : '')}
          aria-pressed={!!running} aria-label={running ? '关闭风扇' : '开启风扇'}
          disabled={busy || running === undefined} onClick={() => void gear(running ? 0 : 1)}>
          <Power size={30} />
        </button>}
      </div>
      {caps?.gear && <div className="segments gears">{([1, 2, 3, 4] as const).map(n =>
        <button key={n} disabled={busy} aria-pressed={level === n} onClick={() => void gear(n)}>
          {n} 档{calibration && <small>{calibration[n - 1]}%</small>}
        </button>)}</div>}
      {caps?.speed && fanSpeed !== undefined && <SpeedControl value={fanSpeed} disabled={busy} onCommit={speed} />}
    </section>
    <div className="column">
      <section className="panel">
        <NatureSwitch />
        <Link to={navigation.power.path} className="row page-link">
          <strong><Battery />{reportedPct !== undefined ? '设备电量' : '电压估算电量'}</strong>
          <span>{(reportedPct ?? pct) === undefined ? '—' : (reportedPct ?? pct) + '%'}<ChevronRight size={18} /></span>
        </Link>
      </section>
      {caps?.timer && <Timer />}
    </div>
  </div>;
}
