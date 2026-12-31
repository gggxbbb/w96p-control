import { useMemo, useState } from 'react';
import { Gauge, Hash, SlidersHorizontal } from 'lucide-react';
import { GridLayout, useContainerWidth, type Layout } from 'react-grid-layout';
import { useDeviceStore } from '../../stores/device';
import { columns, monitorLayout, useMonitorStore } from '../../stores/monitor';
import { DASHBOARD_CARD_KEYS, DASHBOARD_CARD_LABELS, readSettings, useSettingsStore, type DashboardCardKey } from '../../stores/settings';
import { metrics, type Reading } from './metrics';
import 'react-grid-layout/css/styles.css';
import './style.css';

function Meter({ value, range }: { value: number; range: [number, number] }) {
  const percent = Math.max(0, Math.min(100, (value - range[0]) / (range[1] - range[0]) * 100));
  return <svg viewBox="0 0 120 64" className="meter" aria-hidden="true">
    <path d="M8 60a52 52 0 0 1 104 0" stroke="var(--inset)" />
    <path d="M8 60a52 52 0 0 1 104 0" pathLength="100" stroke="var(--accent)" strokeDasharray={percent + ' 100'} />
  </svg>;
}

function Metric({ id, editing, reading }: { id: DashboardCardKey; editing: boolean; reading: Reading }) {
  const { value, unit, range, decimals, estimate } = reading;
  const variant = useMonitorStore(s => s.variants[id]);
  const toggle = useMonitorStore(s => s.toggle);
  const label = DASHBOARD_CARD_LABELS[id];
  const gauge = variant === 'gauge';
  const display = typeof value === 'number' ? value.toFixed(decimals ?? 0) : value ?? '—';
  return <>
    <div className="metric-title">
      <span>{label}</span>
      {editing && range && <button onClick={() => toggle(id)} aria-label={label + (gauge ? '切换为数字' : '切换为仪表')}>
        {gauge ? <Hash size={17} /> : <Gauge size={17} />}
      </button>}
    </div>
    <div className="metric-value">
      {gauge && range && typeof value === 'number' && <Meter value={value} range={range} />}
      <div>{estimate && value !== undefined && '≈ '}{display}
        {value !== undefined && unit && <span>{unit}</span>}
      </div>
    </div>
  </>;
}

export default function Monitor() {
  const [editing, setEditing] = useState(false);
  const { width, mounted, containerRef } = useContainerWidth({ measureBeforeMount: true });
  const size = width >= 1040 ? 'lg' : width >= 820 ? 'md' : width >= 530 ? 'sm' : 'xs';
  const visible = useSettingsStore(s => s.dashboardCards);
  const setCards = useSettingsStore(s => s.setDashboardCards);
  const saved = useMonitorStore(s => s.layouts[size]);
  const save = useMonitorStore(s => s.save);
  const reset = useMonitorStore(s => s.reset);
  const keys = useMemo(() => DASHBOARD_CARD_KEYS.filter(key => visible[key]), [visible]);
  const layout = useMemo(() => monitorLayout(size, keys, saved), [size, keys, saved]);
  const data = metrics(useDeviceStore(s => s));
  const saveLayout = (next: Layout) => save(size, next);
  return <div ref={containerRef} className={editing ? 'monitor editing' : 'monitor'}>
    <div className="monitor-tools">
      {editing && <button onClick={() => {
        if (!confirm('恢复默认指标、排列和显示方式？')) return;
        setCards(readSettings(undefined).dashboardCards);
        reset();
      }}>恢复默认</button>}
      <button className={editing ? 'primary' : ''} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        <SlidersHorizontal size={16} />{editing ? '完成编辑' : '编辑监控'}
      </button>
    </div>
    {editing && <section className="panel">
      <div className="metric-list">{DASHBOARD_CARD_KEYS.map(key => <label key={key}>
        <input type="checkbox" checked={visible[key]} onChange={() => setCards({ ...visible, [key]: !visible[key] })} />
        {DASHBOARD_CARD_LABELS[key]}
      </label>)}</div>
      <p>拖动指标调整位置，拖动右下角调整大小。</p>
    </section>}
    {!keys.length && <p>请在“编辑监控”中选择要显示的指标。</p>}
    {mounted && keys.length > 0 && <GridLayout key={size} width={width} layout={layout}
      gridConfig={{ cols: columns[size], rowHeight: 72, margin: [12, 12], containerPadding: [0, 0] }}
      dragConfig={{ enabled: editing, cancel: 'button, .react-resizable-handle', threshold: 4 }}
      resizeConfig={{ enabled: editing, handles: ['se'] }}
      onDragStop={saveLayout} onResizeStop={saveLayout}>
      {keys.map(key => <div key={key} className="metric">
        <Metric id={key} editing={editing} reading={data[key]} />
      </div>)}
    </GridLayout>}
  </div>;
}
