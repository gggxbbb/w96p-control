import { useMemo, useState } from 'react';
import {
  CURVE_LENGTH, DEFAULT_ENVELOPE, DEFAULT_LAYER, LAYER_OFF, synthesizeWithEnvelope,
  type LayerConfig, type WaveformType,
} from '@gggxbbb/w96p-ble-sdk';
import { Switch } from '../ui/Controls';
import { CurveChart } from './CurveChart';

const waves: Record<WaveformType, string> = {
  sine: '正弦波', triangle: '三角波', square: '方波', sawtooth: '锯齿波', noise: '噪声',
};
const controls = [
  ['amplitude', '振幅', 0, 100, 1], ['frequency', '周期数', 0.5, 8, 0.5],
  ['offset', '偏移', -50, 50, 1], ['phase', '相位', 0, 360, 1],
] as const;
const stages = [
  ['attack', '起音点数', 64, 1], ['decay', '衰减点数', 64, 1],
  ['sustain', '保持系数', 1, 0.05], ['release', '释放点数', 64, 1],
] as const;

export function SignalGenerator({ onSend }: { onSend: (points: number[]) => void }) {
  const [layers, setLayers] = useState<LayerConfig[]>([DEFAULT_LAYER, LAYER_OFF, LAYER_OFF]);
  const [env, setEnv] = useState(DEFAULT_ENVELOPE);
  const invalid = env.enabled && env.attack + env.decay + env.release > CURVE_LENGTH;
  const composite = useMemo(() => synthesizeWithEnvelope(CURVE_LENGTH, layers, env).map(Math.round), [layers, env]);
  function change(index: number, data: Partial<LayerConfig>) {
    setLayers(current => current.with(index, { ...current[index], ...data }));
  }
  return <details className="panel generator">
    <summary>信号发生器</summary>
    <div className="signal-layers">
      {layers.map((layer, i) => <fieldset key={i}>
        <legend>波形 {i + 1}</legend>
        <div className="actions">
          <Switch label={'启用波形 ' + (i + 1)} value={layer.enabled} onChange={enabled => change(i, { enabled })} />
          <select aria-label={'波形 ' + (i + 1) + ' 类型'} disabled={!layer.enabled} value={layer.waveform}
            onChange={e => change(i, { waveform: e.target.value as WaveformType })}>
            {Object.entries(waves).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
          <label><input type="checkbox" disabled={!layer.enabled} checked={layer.invert}
            onChange={e => change(i, { invert: e.target.checked })} />反相</label>
        </div>
        {layer.enabled && controls.map(([key, label, min, max, step]) => <label className="wave-param" key={key}>
          {label}<input type="range" min={min} max={max} step={step} value={layer[key]}
            onChange={e => change(i, { [key]: e.target.valueAsNumber })} />
          <output>{layer[key]}{key === 'phase' && '°'}</output>
        </label>)}
      </fieldset>)}
    </div>
    <div className="signal-result">
      <fieldset>
        <legend>ADSR 包络</legend>
        <Switch label="启用包络" value={env.enabled} onChange={enabled => setEnv({ ...env, enabled })} />
        {env.enabled && stages.map(([key, label, max, step]) => <label className="wave-param" key={key}>
          {label}<input type="range" min="0" max={max} step={step} value={env[key]}
            onChange={e => setEnv({ ...env, [key]: e.target.valueAsNumber })} />
          <output>{env[key]}</output>
        </label>)}
        {invalid && <p role="alert" className="error">起音、衰减和释放的总点数最多为 128。</p>}
      </fieldset>
      <div>
        <CurveChart points={composite} />
        <div className="actions">
          <button className="primary" disabled={invalid || !layers.some(layer => layer.enabled)}
            onClick={() => onSend(composite)}>载入编辑器</button>
          <small>风速 {Math.min(...composite)}% 至 {Math.max(...composite)}%</small>
        </div>
      </div>
    </div>
  </details>;
}
