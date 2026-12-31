import { useEffect, useRef, type PointerEvent } from 'react';
import { CURVE_LENGTH } from '@gggxbbb/w96p-ble-sdk';

interface Drawing {
  pointer: number;
  index: number;
  value: number;
  points: number[];
}

export function CurveCanvas({ points, onChange }: { points: number[]; onChange: (points: number[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Drawing | undefined>(undefined);
  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d');
    if (!context) throw new Error('浏览器无法使用曲线画布');
    function draw() {
      const { width, height } = element.getBoundingClientRect();
      const scale = window.devicePixelRatio;
      element.width = Math.round(width * scale);
      element.height = Math.round(height * scale);
      context!.scale(scale, scale);
      context!.strokeStyle = getComputedStyle(element).color;
      context!.lineJoin = 'round';
      context!.lineWidth = 2.5;
      context!.beginPath();
      points.forEach((v, i) => context!.lineTo(i / (points.length - 1) * width, (1 - v / 100) * height));
      context!.stroke();
    }
    const resize = new ResizeObserver(draw);
    const theme = new MutationObserver(draw);
    resize.observe(element);
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    draw();
    return () => { resize.disconnect(); theme.disconnect(); };
  }, [points]);

  function coordinate(e: PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { index: Math.round(x * (CURVE_LENGTH - 1)), value: Math.round((1 - y) * 100) };
  }

  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { index, value } = coordinate(e);
    const next = points.with(index, value);
    drawing.current = { pointer: e.pointerId, index, value, points: next };
    onChange(next);
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const previous = drawing.current;
    if (previous?.pointer !== e.pointerId) return;
    const { index, value } = coordinate(e);
    if (index === previous.index && value === previous.value) return;
    const next = [...previous.points];
    const steps = Math.abs(index - previous.index);
    const direction = Math.sign(index - previous.index);
    for (let i = 1; i < steps; i++) {
      next[previous.index + direction * i] = Math.round(previous.value + (value - previous.value) * i / steps);
    }
    next[index] = value;
    drawing.current = { pointer: e.pointerId, index, value, points: next };
    onChange(next);
  }

  return <div className="curve-drawing">
    <canvas ref={canvas} aria-label="自然风曲线，拖动绘制风速" onPointerDown={start} onPointerMove={move}
      onPointerUp={move} onLostPointerCapture={() => { drawing.current = undefined; }} />
    <div aria-hidden="true">{[1, 32, 64, 96, CURVE_LENGTH].map(i => <span key={i}>{i}</span>)}</div>
  </div>;
}
