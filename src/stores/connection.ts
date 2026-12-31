import type { SessionState } from '@gggxbbb/w96p-ble-sdk';
import { create } from 'zustand';

interface ConnectionState extends SessionState {
  demo: boolean;
  busy: boolean;
  error?: string;
}

export const useConnectionStore = create<ConnectionState>(() => ({
  state: 'idle', connected: false, isCompat: false, demo: false, busy: false,
}));
