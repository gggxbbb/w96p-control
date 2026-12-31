import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { useBle } from '../../hooks/useBle';
import { useConnectionStore } from '../../stores/connection';
import { useToastStore } from '../../stores/toast';
import { SpeedControl } from './SpeedControl';

declare module 'vitest/browser' {
  interface BrowserCommands {
    adjustSlider: (source: 'mouse' | 'touch' | 'cancel' | 'keyboard') => Promise<void>;
  }
}

function SpeedInput() {
  const { busy, speed } = useBle();
  return <SpeedControl value={50} disabled={busy} onCommit={speed} />;
}

it.each(['mouse', 'touch', 'keyboard', 'cancel'] as const)('%s 风速操作只在结束时提交，失败后恢复原值', async source => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let submissions = 0;
  const stop = useConnectionStore.subscribe((state, last) => {
    if (state.busy && !last.busy) submissions++;
  });
  try {
    flushSync(() => root.render(<SpeedInput />));
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    await commands.adjustSlider(source);
    expect(submissions).toBe(source === 'cancel' ? 0 : 1);
    if (submissions) expect(useToastStore.getState().msg).toContain('未连接设备');
    await expect.poll(() => slider.valueAsNumber).toBe(50);
  } finally {
    stop();
    root.unmount();
    host.remove();
  }
});
