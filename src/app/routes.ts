import { lazy } from 'react';
import { BatteryCharging, Fan, Settings2, Wind } from 'lucide-react';

export const navigation = {
  control: { path: '/', title: '控制', icon: Fan, page: lazy(() => import('../pages/control')) },
  wind: { path: '/nature-wind', title: '自然风', icon: Wind, page: lazy(() => import('../pages/nature-wind')) },
  power: { path: '/power', title: '电源', icon: BatteryCharging, page: lazy(() => import('../pages/power')) },
  settings: { path: '/settings', title: '设置', icon: Settings2, page: lazy(() => import('../pages/settings')) },
};

export const details = {
  learn: { path: '/battery-learn', title: '电池学习记录', parent: navigation.power, page: lazy(() => import('../pages/battery-learn')) },
  registers: { path: '/power-config', title: '电源寄存器', parent: navigation.power, page: lazy(() => import('../pages/power-config')) },
  firmware: { path: '/ota', title: '固件信息', parent: navigation.settings, page: lazy(() => import('../pages/ota')) },
  diagnostic: { path: '/debug/ble', title: '蓝牙诊断', parent: navigation.settings, page: lazy(() => import('../pages/debug-ble')) },
};

export const pages = [...Object.values(navigation), ...Object.values(details)];
export const redirects = {
  '/easy': '/', '/fan': '/?view=more', '/dashboard': '/?view=monitor', '/history': '/?view=monitor',
};
