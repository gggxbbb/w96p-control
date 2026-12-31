import { useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface Props {
  value: number;
  disabled: boolean;
  onCommit: (value: number) => Promise<boolean>;
}

const adjustKeys = new Set(['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function SpeedControl({ value, disabled, onCommit }: Props) {
  const [preview, setPreview] = useState<number>();
  const [number, setNumber] = useState<string>();
  const latest = useRef<number | undefined>(undefined);
  const pointer = useRef<number | undefined>(undefined);
  const keyboard = useRef(false);
  const shown = preview ?? value;

  function cancel() {
    keyboard.current = false;
    pointer.current = undefined;
    latest.current = undefined;
    setPreview(undefined);
  }

  async function commit() {
    const target = latest.current;
    latest.current = undefined;
    keyboard.current = false;
    pointer.current = undefined;
    if (!disabled && target !== undefined && target !== value) await onCommit(target);
    setPreview(undefined);
  }

  return <div className="speed-controls">
    <form className="speed-entry" onSubmit={async e => {
      e.preventDefault();
      if (number !== undefined && await onCommit(Number(number))) setNumber(undefined);
    }}>
      <label>风速</label>
      <input type="number" aria-label="指定风速" min={0} max={100} step={1} required disabled={disabled}
        value={number ?? shown} onChange={e => setNumber(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') setNumber(undefined); }} />
      <span>%</span>
      {number !== undefined && <>
        <button disabled={disabled} className="primary">应用</button>
        <button type="button" onClick={() => setNumber(undefined)}>取消</button>
      </>}
    </form>
    <div className="speed-range">
      <button aria-label="降低风速" disabled={disabled || value === 0 || number !== undefined}
        onClick={() => void onCommit(value - 1)}><Minus /></button>
      <input type="range" min={0} max={100} step={1} value={shown}
        aria-label="调节风速" aria-valuetext={shown + '%'} disabled={disabled || number !== undefined}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onChange={e => {
          latest.current = e.currentTarget.valueAsNumber;
          setPreview(latest.current);
          if (pointer.current === undefined && !keyboard.current) void commit();
        }}
        onPointerUp={e => { if (pointer.current === e.pointerId) void commit(); }}
        onPointerCancel={cancel}
        onLostPointerCapture={e => { if (pointer.current === e.pointerId) cancel(); }}
        onKeyDown={e => {
          if (e.key === 'Escape') cancel();
          if (adjustKeys.has(e.key)) keyboard.current = true;
        }}
        onKeyUp={e => { if (keyboard.current && adjustKeys.has(e.key)) void commit(); }}
        onBlur={() => { if (keyboard.current) void commit(); else if (pointer.current !== undefined) cancel(); }}
      />
      <button aria-label="提高风速" disabled={disabled || value === 100 || number !== undefined}
        onClick={() => void onCommit(value + 1)}><Plus /></button>
    </div>
  </div>;
}
