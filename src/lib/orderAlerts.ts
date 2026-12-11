/**
 * Browser notifications for new orders on the shop owner's devices.
 * Uses a service worker (public/order-sw.js) and the standard Web Push API: free, no app to install.
 */
import { orderApi } from '@/lib/api';

/** Fired on window whenever orders may have changed, so the Orders page can reload. */
export const ORDERS_CHANGED_EVENT = 'oneqr-orders-changed';
/** Fired by the Orders page after it changes an order itself. */
export const ORDERS_LOCAL_CHANGE_EVENT = 'oneqr-orders-local-change';

const SW_URL = '/order-sw.js';
const SW_SCOPE = '/dashboard/';

export type AlertStatus =
  | 'unsupported'        // this browser cannot receive web push
  | 'needs-home-screen'  // iPhone/iPad: must be opened from the home screen first
  | 'blocked'            // the person said "Block"
  | 'off'                // supported, not turned on on this device
  | 'on';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Short description of this device, shown in the owner's list of devices. */
export const deviceLabel = () => {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : isIos() ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
};

const keyToBytes = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
};

const registration = () => navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });

export const getAlertStatus = async (): Promise<AlertStatus> => {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
};

/** Runs one step of turning alerts on; if it fails, tells the server which step and why, then rethrows. */
const step = async <T,>(name: string, run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    orderApi.pushLog({ step: name, message, device: deviceLabel() }).catch(() => {});
    throw new Error(`${message} (${name})`);
  }
};

/** Waits for the service worker to be active, without hanging forever. */
const activeWorker = (reg: ServiceWorkerRegistration) => new Promise<void>((resolve, reject) => {
  const worker = reg.installing || reg.waiting || reg.active;
  if (reg.active) return resolve();
  if (!worker) return reject(new Error('No service worker'));
  const timer = setTimeout(() => reject(new Error('Service worker did not start')), 15000);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'activated') { clearTimeout(timer); resolve(); }
    if (worker.state === 'redundant') { clearTimeout(timer); reject(new Error('Service worker failed to install')); }
  });
});

/** Asks for permission and registers this device. Must be called from a click/tap. */
export const enableOrderAlerts = async (): Promise<AlertStatus> => {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'needs-home-screen' : 'unsupported';
  const permission = await step('permission', () => Notification.requestPermission());
  if (permission !== 'granted') {
    orderApi.pushLog({ step: 'permission', message: `Permission ${permission}`, device: deviceLabel() }).catch(() => {});
    return permission === 'denied' ? 'blocked' : 'off';
  }

  const reg = await step('register', () => registration());
  await step('activate', () => activeWorker(reg));
  const { publicKey } = await step('key', () => orderApi.pushKey());
  let sub = await step('existing', () => reg.pushManager.getSubscription());
  // A subscription made with an older key cannot be used: replace it.
  const current = sub?.options?.applicationServerKey;
  if (sub && current && btoa(String.fromCharCode(...new Uint8Array(current))) !== btoa(String.fromCharCode(...keyToBytes(publicKey)))) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) sub = await step('subscribe', () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
  const saved = sub;
  await step('save', () => orderApi.pushSubscribe(saved.toJSON(), deviceLabel()));
  return 'on';
};

export const disableOrderAlerts = async () => {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await orderApi.pushUnsubscribe(sub.endpoint, deviceLabel()).catch(() => {});
    await sub.unsubscribe();
  }
};

/** Re-sends this device's subscription after login, so a renewed browser subscription keeps working. */
export const refreshOrderAlerts = async () => {
  try {
    if ((await getAlertStatus()) !== 'on') return;
    const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await orderApi.pushSubscribe(sub.toJSON(), deviceLabel());
  } catch (err) {
    // Not shown to the owner, but recorded so a device that stops getting alerts can be diagnosed.
    orderApi.pushLog({ step: 'refresh', message: err instanceof Error ? `${err.name}: ${err.message}` : String(err), device: deviceLabel() }).catch(() => {});
  }
};

/** Listens for pushes arriving while the dashboard is open. Returns an unsubscribe function. */
export const onPushMessage = (handler: (kind?: string) => void) => {
  if (!('serviceWorker' in navigator)) return () => {};
  const listener = (event: MessageEvent) => {
    if (event.data?.type === 'oneqr-push') handler(event.data.kind);
  };
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
};
