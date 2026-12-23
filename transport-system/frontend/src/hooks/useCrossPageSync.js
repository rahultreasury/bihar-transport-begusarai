import { useEffect, useRef } from 'react';

const STORAGE_KEY = 'transport-sync-refresh';
const EVENT_NAME = 'transport-data-changed';

export function broadcastDataChange(page = 'bookings') {
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { page, at: Date.now() } }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ page, at: Date.now() }));
  } catch (e) {
    // localStorage/storage not available; silently ignore
  }
}

/**
 * Cross-page data sync hook.
 * Listens for:
 *   1. Custom 'transport-data-changed' window events (fired by broadcastDataChange)
 *   2. localStorage 'storage' events from sibling tabs
 *   3. window 'focus' and 'visibilitychange' events (tab reactivation)
 *
 * Calls onChanged whenever a relevant trigger fires so other pages refetch
 * KPIs, counts, and lists without requiring a manual browser refresh.
 */
export function useCrossPageSync({ onChanged, enabled = true }) {
  const handlerRef = useRef(onChanged);
  handlerRef.current = onChanged;

  useEffect(() => {
    if (!enabled) return;

    const onCustomEvent = (e) => {
      const detail = e.detail || {};
      // Refresh regardless of originating page — the data that changed may
      // affect KPI totals shown on this page too.
      if (
        detail.page === 'bookings' ||
        detail.page === 'enquiries' ||
        detail.page === 'vehicle-hire' ||
        detail.page === 'vehicles' ||
        detail.page === 'drivers' ||
        detail.page === 'owners' ||
        !detail.page
      ) {
        handlerRef.current?.();
      }
    };

    const onStorageEvent = (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        handlerRef.current?.();
      }
    };

    const onFocus = () => handlerRef.current?.();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') handlerRef.current?.();
    };

    window.addEventListener(EVENT_NAME, onCustomEvent);
    window.addEventListener('storage', onStorageEvent);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener(EVENT_NAME, onCustomEvent);
      window.removeEventListener('storage', onStorageEvent);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);
}
