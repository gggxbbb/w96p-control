import { create } from 'zustand';
import { Workbox } from 'workbox-window';
import { useConnectionStore } from './connection';
import { useCurveStore } from './curve';
import { reportError, useToastStore } from './toast';

interface UpdateState {
  available: boolean;
  checking: boolean;
  offline: boolean;
  pending: boolean;
  applying: boolean;
}

export const useUpdateStore = create<UpdateState>(() => ({
  available: false, checking: false, offline: false, pending: false, applying: false,
}));
let worker: Workbox;
let registration: ServiceWorkerRegistration;
let needsReload = false;

export function updateBlocker(connected: boolean, busy: boolean, hasDraft: boolean) {
  if (busy) return '请等待设备操作完成';
  if (connected) return '请先断开设备，再更新应用';
  if (hasDraft) return '请先写入或舍弃自然风草稿，再更新应用';
}

function blocked() {
  const { connected, state, busy } = useConnectionStore.getState();
  return updateBlocker(connected, busy || state === 'connecting', !!Object.keys(useCurveStore.getState().drafts).length);
}

export async function registerUpdates() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const original = navigator.serviceWorker.controller;
  worker = new Workbox('/sw.js', { updateViaCache: 'none' });
  worker.addEventListener('waiting', () => useUpdateStore.setState({ pending: true }));
  worker.addEventListener('activated', () => useUpdateStore.setState({ offline: true }));
  worker.addEventListener('controlling', () => {
    // 其他标签页也能激活更新。此页面保留正在编辑的内容，等待用户重新加载。
    if (original && navigator.serviceWorker.controller !== original) {
      needsReload = true;
      useUpdateStore.setState({ pending: true });
    }
  });
  const current = await worker.register({ immediate: true });
  if (!current) throw new Error('离线服务注册失败');
  registration = current;
  useUpdateStore.setState({ available: true, offline: !!current.active, pending: !!current.waiting || needsReload });
}

export async function checkForUpdate() {
  useUpdateStore.setState({ checking: true });
  try {
    await registration.update();
    if (!registration.waiting) {
      useToastStore.getState().show(registration.installing ? '正在下载更新' : '已是最新版本');
    }
  } catch (error) {
    reportError(error);
  } finally {
    useUpdateStore.setState({ checking: false, pending: !!registration.waiting || needsReload });
  }
}

export function applyUpdate() {
  const reason = blocked();
  if (reason) return reportError(reason);
  const target = registration.waiting;
  if (!target && needsReload) return location.reload();
  if (!target) {
    useUpdateStore.setState({ pending: false });
    return reportError('请重新检查更新');
  }
  // 激活期间原服务会先失效。只检查用户选择的这个更新的最终状态。
  const finish = () => {
    if (target.state !== 'activated' && target.state !== 'redundant') return;
    target.removeEventListener('statechange', finish);
    if (target.state === 'redundant') {
      useUpdateStore.setState({ applying: false, pending: !!registration.waiting || needsReload });
      return reportError('更新未能激活，请重新检查');
    }
    needsReload = true;
    useUpdateStore.setState({ offline: true, applying: false, pending: true });
    const current = blocked();
    if (current) return reportError(current);
    location.reload();
  };
  target.addEventListener('statechange', finish);
  useUpdateStore.setState({ applying: true });
  worker.messageSkipWaiting();
}
