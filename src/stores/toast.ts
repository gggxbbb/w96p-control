import { create } from 'zustand';

interface ToastState {
  msg: string | null;
  error: boolean;
  show: (m: string, error?: boolean) => void;
  clear: () => void;
}

export const useToastStore = create<ToastState>((set) => ({
  msg: null,
  error: false,
  show: (m, error = false) => set({ msg: m, error }),
  clear: () => set({ msg: null }),
}));

export function errorText(error: unknown) {
  if (error instanceof DOMException && error.name === 'NotFoundError') return '没有选择设备，请确认风扇已开机且蓝牙可用';
  if (error instanceof DOMException && error.name === 'SecurityError') return '蓝牙访问受限，请检查网站权限';
  return error instanceof Error ? error.message : String(error);
}

export function reportError(error: unknown) {
  useToastStore.getState().show(errorText(error), true);
}
