import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const runningInDesktopShell =
  typeof window !== 'undefined' &&
  (Boolean(window.wikikluisDesktop?.isDesktop) ||
    /Electron\//i.test(navigator.userAgent));

if (runningInDesktopShell) {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => undefined);
  }
} else {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
