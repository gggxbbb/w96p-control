import { useMemo } from 'react';
import { CURVE_LENGTH, DEFAULT_CURVE, PRESETS, randomCurve } from '@gggxbbb/w96p-ble-sdk';
import { Shuffle } from 'lucide-react';
import { Connect } from '../../components/connection/Connect';
import { NatureSwitch } from '../../components/fan/NatureSwitch';
import { CurveCanvas } from '../../components/nature-wind/CurveCanvas';
import { CurveChart } from '../../components/nature-wind/CurveChart';
import { SignalGenerator } from '../../components/nature-wind/SignalGenerator';
import { Panel } from '../../components/ui/Controls';
import { useBle } from '../../hooks/useBle';
import { parseCurve, useCurveStore } from '../../stores/curve';
import { useDeviceStore } from '../../stores/device';
import { useSaveErrors } from '../../stores/persistence';
import { useSettingsStore } from '../../stores/settings';
import { useToastStore } from '../../stores/toast';
import './style.css';

function CurveStats({ points }: { points: number[] }) {
  const average = points.reduce((sum, point) => sum + point, 0) / points.length;
  return <div className="curve-stats">
    <span>最低 {Math.min(...points)}%</span><span>最高 {Math.max(...points)}%</span>
    <span>平均 {average.toFixed(1)}%</span>
  </div>;
}

function WindDevice() {
  const ble = useBle();
  const caps = useDeviceStore(s => s.capabilities);
  const curve = useDeviceStore(s => s.natureCurve);
  const time = useDeviceStore(s => s.natureCurveReadAt);
  const count = useDeviceStore(s => s.natureWindSum);
  const { drafts, active, activeName, select } = useCurveStore();
  const draft = drafts[active];

  if (!ble.connected) return <Panel title="设备曲线">
    <p>可以离线编辑。连接设备后即可读取或写入曲线。</p>
    <Connect />
    {(Object.keys(drafts).length > 0 || active !== 'offline') && <label className="draft-select">草稿归属
      <select value={active} onChange={e => select(e.target.value)}>
        <option value="offline">离线草稿</option>
        {Array.from(new Set([...Object.keys(drafts), active])).filter(key => key !== 'offline').map(key =>
          <option key={key} value={key}>{drafts[key]?.name ?? activeName ?? '上次连接的设备'}</option>)}
      </select>
    </label>}
  </Panel>;

  return <Panel title="设备曲线" extra={time && <small>{new Date(time).toLocaleTimeString('zh-CN')} 读取</small>}>
    <NatureSwitch />
    {curve ? <>
      <CurveChart points={curve} />
      <CurveStats points={curve} />
      {count !== undefined && <small>设备报告点数 {count}</small>}
    </> : <p>{caps?.readCurve ? '等待读取设备曲线' : '此设备未提供曲线读取功能'}</p>}
    <div className="actions curve-actions">
      {caps?.readCurve && <button disabled={ble.busy} onClick={() => void ble.readCurve()}>读取设备曲线</button>}
      {caps?.saveCurve && <>
        <button disabled={ble.busy || !curve || !!draft} onClick={() => {
          if (confirm('将设备当前使用的曲线写入闪存，断电后保留？')) void ble.saveCurve();
        }}>保存到闪存</button>
        <button disabled={ble.busy} onClick={() => {
          if (confirm('恢复风扇的出厂曲线？本地编辑草稿会保留。')) void ble.restoreCurve();
        }}>恢复出厂曲线</button>
      </>}
    </div>
  </Panel>;
}

export default function NatureWind() {
  const ble = useBle();
  const device = useDeviceStore(s => s.natureCurve);
  const writable = useDeviceStore(s => s.capabilities?.writeCurve);
  const mode = useSettingsStore(s => s.curveEditorMode);
  const setMode = useSettingsStore(s => s.setCurveMode);
  const { active, drafts, edit, discard, loadOffline } = useCurveStore();
  const saveError = useSaveErrors(s => s['自然风草稿']);
  const draft = drafts[active];
  const text = draft?.text ?? (device ?? DEFAULT_CURVE).join(' ');
  const { points, error } = useMemo(() => parseCurve(text), [text]);
  const change = (values: number[]) => edit(values.join(' '));
  const editingText = mode === 'textarea' || !!error;
  const write = async () => {
    if (!points) return;
    if (await ble.writeCurve(points) && draft) discard(active, draft);
  };
  return <>
    <div className="page-head"><h1>自然风</h1></div>
    <div className="column">
      <div className="columns wind-editor">
        <Panel title="风速曲线" extra={<div className="segments">
          <button disabled={!!error} aria-pressed={!editingText} onClick={() => setMode('canvas')}>画布</button>
          <button aria-pressed={editingText} onClick={() => setMode('textarea')}>文本</button>
        </div>}>
          <div className="actions presets">
            {Object.values(PRESETS).map(preset => <button key={preset.label}
              onClick={() => change(preset.data)}>{preset.label}</button>)}
            <button onClick={() => change(randomCurve(20, 90))}><Shuffle size={15} />随机</button>
          </div>
          {editingText ? <>
            <label htmlFor="points">输入 {CURVE_LENGTH} 个 0 至 100 的整数，用空格或换行分隔。</label>
            <textarea id="points" rows={6} value={text} spellCheck={false} aria-invalid={!!error}
              onChange={e => edit(e.target.value)} />
            {error ? <p className="error" role="alert">{error}</p> : <CurveChart points={points!} />}
          </> : <CurveCanvas key={active} points={points!} onChange={change} />}
          {points && <CurveStats points={points} />}
          <div className="actions curve-actions">
            {ble.connected && !ble.demo && drafts.offline && !draft &&
              <button onClick={loadOffline} disabled={ble.busy}>载入离线草稿</button>}
            {ble.connected && writable && <button className="primary" disabled={ble.busy || !points || !draft}
              onClick={write}>写入设备</button>}
            {draft && <button disabled={ble.busy} onClick={() => {
              if (confirm('舍弃当前草稿？')) discard(active, draft);
            }}>舍弃草稿</button>}
            <small>{draft ? saveError ? '尚未保存' : '已保存到本机' : device ? '来自设备' : '平滑预设'}</small>
          </div>
        </Panel>
        <WindDevice />
      </div>
      <SignalGenerator onSend={points => {
        change(points);
        useToastStore.getState().show('已载入编辑器');
        window.scrollTo({ top: 0, behavior: 'instant' });
      }} />
    </div>
  </>;
}
