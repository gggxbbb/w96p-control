import { useState } from 'react';
import { defaultSpeeds, MAX_TIMER_SECONDS } from '@gggxbbb/w96p-ble-sdk';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';
import { fmtShutdown } from '../../lib/format';
import { Panel, Row, Switch } from '../ui/Controls';

type Speeds = [number, number, number, number];

function Calibration({ values }: { values?: Speeds }) {
  const { calibrate, busy } = useBle();
  const compat = useDeviceStore(s => s.isCompatMode);
  const [draft, setDraft] = useState<string[]>();
  const speeds = draft ?? values?.map(String);
  if (!speeds) return <p>等待设备返回档位风速。</p>;
  const invalid = speeds.some((v, i) => i > 0 && Number(v) < Number(speeds[i - 1]));
  return <Panel title="档位风速校准">
    <form className="column compact" onSubmit={async e => {
      e.preventDefault();
      if (!invalid && await calibrate(speeds.map(Number) as Speeds)) setDraft(undefined);
    }}>
      {speeds.map((value, i) => <div className="calibration" key={i}>
        <span>{i + 1} 档</span>
        <input type="range" min={0} max={100} disabled={busy} value={value || 0} aria-label={i + 1 + ' 档校准'}
          onChange={e => setDraft(speeds.with(i, e.target.value))} />
        <input aria-label={i + 1 + ' 档风速'} type="number" required disabled={busy} min={0} max={100} value={value}
          onChange={e => setDraft(speeds.with(i, e.target.value))} />
        <span>%</span>
      </div>)}
      {invalid && <p className="error">后一档风速应大于或等于前一档。</p>}
      <div className="actions">
        <button className="primary" disabled={!draft || invalid || busy}>应用校准</button>
        {compat !== undefined && <button type="button" disabled={busy}
          onClick={() => setDraft(defaultSpeeds(compat).map(String))}>填入默认值</button>}
        {draft && <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>取消</button>}
      </div>
    </form>
  </Panel>;
}

function Seconds({ label, value, min, max, zero, apply }: {
  label: string; value?: number; min: number; max: number; zero: string; apply: (value: number) => Promise<boolean>;
}) {
  const { busy } = useBle();
  const [draft, setDraft] = useState<string>();
  return <form className="actions" onSubmit={async e => {
    e.preventDefault();
    if (await apply(Number(draft))) setDraft(undefined);
  }}>
    <input type="number" aria-label={label} required disabled={busy} min={min} max={max} value={draft ?? ''}
      placeholder={String(value ?? min)} onChange={e => setDraft(e.target.value)} />秒
    <button disabled={busy || !draft}>应用</button>
    <button type="button" disabled={busy} onClick={async () => { if (await apply(0)) setDraft(undefined); }}>{zero}</button>
  </form>;
}

export function More() {
  const ble = useBle();
  const caps = useDeviceStore(s => s.capabilities);
  const delay = useDeviceStore(s => s.shutdownDelaySec);
  const down = useDeviceStore(s => s.gearDownMode);
  const values = useDeviceStore(s => s.speedCalib);
  const turbo = useDeviceStore(s => s.turboOn);
  const turboTime = useDeviceStore(s => s.turboTimeSec);
  const remaining = useDeviceStore(s => s.turboCountdownSec);
  const light = useDeviceStore(s => s.lightLevel);
  const showSerial = useDeviceStore(s => s.bleSnEnabled);
  const [name, setName] = useState('');
  if (!caps) return <p>正在读取设备能力…</p>;
  const basic = caps.calibration || caps.gearDown || caps.shutdown;
  const extra = caps.turbo || caps.light || caps.bleSn || caps.bleName;
  if (!basic && !extra) return <p>当前设备尚未报告可用的扩展控制。</p>;
  return <div className={basic && extra ? 'columns' : 'column'}>
    {basic && <div className="column">
      {caps.calibration && <Calibration values={values} />}
      {caps.gearDown && <Panel title="按键降档方式">
        <div className="segments">
          {['逐级降档', '直接关机'].map((label, i) => <button key={label}
            aria-pressed={down === i} disabled={ble.busy} onClick={() => void ble.gearDown(i === 1)}>{label}</button>)}
        </div>
      </Panel>}
      {caps.shutdown && <Panel title="蓝牙自动休眠" extra={delay === undefined ? '—' : fmtShutdown(delay)}>
        <Seconds label="蓝牙自动休眠秒数" value={delay} min={10} max={MAX_TIMER_SECONDS} apply={ble.delay} zero="永不休眠" />
      </Panel>}
    </div>}
    {extra && <div className="column">
      {caps.turbo && <Panel title="Turbo" extra={remaining === undefined ? undefined : '剩余 ' + remaining + ' 秒'}>
        {caps.readTurbo
          ? <Row label="强力送风"><Switch label="Turbo 开关" value={turbo} onChange={ble.turbo} disabled={ble.busy} /></Row>
          : <div className="actions">
            <button disabled={ble.busy} onClick={() => void ble.turbo(true)}>开启 Turbo</button>
            <button disabled={ble.busy} onClick={() => void ble.turbo(false)}>关闭 Turbo</button>
          </div>}
        {caps.turboTimeMax > 0 && <>
          <p>持续时间 {turboTime ?? '—'} 秒，可设置 1 至 {caps.turboTimeMax} 秒。</p>
          <Seconds label="Turbo 秒数" value={turboTime} min={1} max={caps.turboTimeMax} apply={ble.turboTime} zero="恢复默认" />
        </>}
      </Panel>}
      {caps.light && <Panel title="指示灯亮度">
        <div className="segments">{['关闭', '低', '中低', '中高', '最高'].map((label, i) =>
          <button key={label} disabled={ble.busy} aria-pressed={light === i} onClick={() => void ble.light(i)}>{label}</button>)}</div>
      </Panel>}
      {(caps.bleSn || caps.bleName) && <Panel title="蓝牙名称">
        {caps.bleSn && <Row label="显示序列号">
          <Switch label="显示序列号" value={showSerial} disabled={ble.busy} onChange={ble.showSerial} />
        </Row>}
        {caps.bleName && <form className="actions" onSubmit={async e => {
          e.preventDefault();
          if (await ble.rename(name)) setName('');
        }}>
          <input type="text" required disabled={ble.busy} aria-label="蓝牙名称" placeholder="最多 17 字节" value={name}
            onChange={e => setName(e.target.value)} />
          <button disabled={ble.busy}>应用名称</button>
        </form>}
      </Panel>}
    </div>}
  </div>;
}
