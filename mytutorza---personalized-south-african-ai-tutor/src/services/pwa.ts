// MyTutorZA PWA bootstrap: service worker registration, background sync,
// offline session caching + Web Push notifications.

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || '';
const SYNC_TAG = 'mytutorza-data-sync';

let pushSubscription: PushSubscription | null = null;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const jsonPayload = decodeURIComponent(
    atob(base64)
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
  const bytes = Uint8Array.from(atob(jsonPayload), (c) => c.charCodeAt(0));
  return bytes;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return registration;
}

export async function enableBackgroundSync(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync;
    if (syncManager) {
      await syncManager.register(SYNC_TAG);
    }
  } catch (err) {
    console.warn('Background sync registration failed:', err);
  }
}

export async function enablePushNotifications(): Promise<PushSubscription | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    console.warn('Push notifications not supported on this device/browser.');
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return null;
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    pushSubscription = existing;
    return existing;
  }
  const options: PushSubscriptionOptionsInit = { userVisibleOnly: true };
  if (VAPID_PUBLIC_KEY) {
    options.applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as unknown as BufferSource;
  }
  const subscription = await registration.pushManager.subscribe(options);
  pushSubscription = subscription;
  try {
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
  } catch (err) {
    console.warn('Push subscription register call failed:', err);
  }
  return subscription;
}

export async function disablePushNotifications(): Promise<void> {
  try {
    const current = pushSubscription;
    if (current) {
      await current.unsubscribe();
      pushSubscription = null;
    }
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: current?.endpoint || '' }),
    });
  } catch (err) {
    console.warn('Push unsubscribe failed:', err);
  }
}

export async function initPWA(): Promise<void> {
  await registerServiceWorker();
  await enableBackgroundSync();
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    await enablePushNotifications().catch((err) => console.warn('Push enable failed:', err));
  }
}
