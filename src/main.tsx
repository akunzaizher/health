import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, registerPlugin } from '@capacitor/core';
import './index.css';
import App from './App';
import {
  registerCapacitorPedometerPlugin,
  type BackgroundPedometerCapacitorPlugin,
} from './services/nativePedometerBridge';

if (Capacitor.isNativePlatform()) {
  const nativePedometer = registerPlugin<BackgroundPedometerCapacitorPlugin>('BackgroundPedometer');
  registerCapacitorPedometerPlugin(nativePedometer);
}

if ('serviceWorker' in navigator && import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
