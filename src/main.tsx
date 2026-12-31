import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { pauseLearning, useBatteryLearnStore } from './stores/batteryLearn';
import { useSettingsStore } from './stores/settings';
import { reportError } from './stores/toast';
import { registerUpdates } from './stores/update';
import './styles.css';

const dark = window.matchMedia('(prefers-color-scheme: dark)');
function setTheme() {
  const { theme } = useSettingsStore.getState();
  const value = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = value;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value === 'dark' ? '#101d21' : '#f2f6f7');
}

setTheme();
useSettingsStore.subscribe(setTheme);
dark.addEventListener('change', setTheme);
void useBatteryLearnStore.getState().load().catch(pauseLearning);
void registerUpdates().catch(reportError);

createRoot(document.getElementById('root')!).render(
  <StrictMode><RouterProvider router={router} /></StrictMode>,
);
