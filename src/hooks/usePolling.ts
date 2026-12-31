import { useEffect } from 'react';
import { useSettingsStore } from '../stores/settings';
import { updatePolling } from './useBle';

export function usePolling() {
  const interval = useSettingsStore(s => s.pollIntervalMs);
  useEffect(() => {
    updatePolling();
    document.addEventListener('visibilitychange', updatePolling);
    return () => document.removeEventListener('visibilitychange', updatePolling);
  }, [interval]);
}
