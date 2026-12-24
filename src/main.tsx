import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, registerPlugin } from '@capacitor/core';
import './index.css';
import App from './App';
import { initGlobalVsync } from './services/vsyncScheduler';
import {
  registerCapacitorPedometerPlugin,
  type BackgroundPedometerCapacitorPlugin,
} from './services/nativePedometerBridge';
import {
  registerCapacitorBleScalePlugin,
  type BleScaleCapacitorPlugin,
} from './services/nativeBleScaleBridge';
import {
  registerCapacitorLocationPlugin,
  type PreciseLocationCapacitorPlugin,
} from './services/nativeLocationBridge';

initGlobalVsync();

if (Capacitor.isNativePlatform()) {
  const nativePedometer = registerPlugin<BackgroundPedometerCapacitorPlugin>('BackgroundPedometer');
  registerCapacitorPedometerPlugin(nativePedometer);
  const nativeBleScale = registerPlugin<BleScaleCapacitorPlugin>('BleScale');
  registerCapacitorBleScalePlugin(nativeBleScale);
  const nativeLocation = registerPlugin<PreciseLocationCapacitorPlugin>('PreciseLocation');
  registerCapacitorLocationPlugin(nativeLocation);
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
