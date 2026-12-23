/**
 * useEnquiryRealtime.js
 * ---------------------------------------------------------------------------
 * Live updates for the enquiry confirmation page and the admin workspace.
 *
 * TWO TRANSPORTS, ONE CONTRACT
 * The hook always delivers the same `onUpdate` callback, whether the change
 * arrived over a socket or over a poll. Consumers never branch on transport.
 *
 *   1. Socket.IO (preferred) — instant push, scoped to `enquiry:<id>` for a
 *      customer and `admin:enquiries` for an admin. The server authorises the
 *      room join; the client only ever *requests* one.
 *   2. Polling (fallback) — a recursive timeout (never overlapping) that runs
 *      at a slower cadence when the socket is DOWN and pauses entirely while
 *      the tab is hidden. Returning to a visible tab performs one catch-up read.
 *      This is what makes the feature survive a proxy that strips WebSocket
 *      upgrades.
 *
 * AUTHENTICATION
 * A customer uses their scoped enquiry token when they are not logged in; a
 * logged-in user or an admin uses the regular user JWT. Both are accepted by
 * the server's socket handshake.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import api from '../services/api';
import { getStoredEnquiryToken } from '../services/enquiryAPI';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || '';

/** Strip the trailing `/api` so we connect to the socket origin, not the REST base. */
function resolveSocketOrigin() {
  if (!SOCKET_URL) return '';
  try {
    const url = new URL(SOCKET_URL, window.location.origin);
    url.pathname = url.pathname.replace(/\/api\/?$/, '');
    return url.origin;
  } catch {
    return SOCKET_URL.replace(/\/api\/?$/, '');
  }
}

/** Events that mean "something changed, re-read the enquiry". */
const ENQUIRY_EVENTS = [
  'enquiry:created',
  'enquiry:updated',
  'vehicle:assigned',
  'driver:assigned',
  'quote:created',
  'quote:updated',
  'quote:ready',
  'customer:accepted',
  'customer:rejected',
  'booking:confirmed',
  'booking:cancelled',
  'trip:started',
  'trip:completed',
];

/**
 * Poll cadence, used only as a fallback / safety net behind Socket.IO.
 *
 * ACTIVE: socket connected and tab visible — 12s keeps a customer screen within
 * one tick of the database while still being gentle on the API.
 * DEGRADED: socket unavailable (stripped WebSocket upgrades, proxy, outage) —
 * fall back to a much slower 60s poll instead of hammering the REST endpoint at
 * the active cadence. Hidden tabs never poll: visibility pauses the timer
 * entirely and returning to the tab performs one catch-up read before resuming.
 */
const POLL_ACTIVE_MS = 12000;
const POLL_DEGRADED_MS = 60000;

/**
 * Minimum gap between two SOCKET-DRIVEN re-reads.
 *
 * ONE admin action ("Assign Resources", "Send Quotation") makes the server emit
 * several events in a row, and every one of them used to trigger its own REST
 * round trip. This coalesces such a burst into a single re-read, so the page
 * converges on the same server state with ONE request instead of N. The 12s poll
 * is still there as the safety net if an event is ever missed.
 */
const SOCKET_REFETCH_COALESCE_MS = 1000;

/**
 * @param {Object} options
 * @param {string} [options.enquiryIdOrNumber] - subscribe to this enquiry's room
 * @param {'customer'|'admin'|'driver'|'partner'} [options.role='customer']
 * @param {boolean} [options.enabled=true]
 * @param {(payload?:object) => void} [options.onUpdate] - fired on any change
 * @param {() => Promise<object>} [options.refetch] - re-read the enquiry
 * @param {string} [options.currentStatus] - the enquiry's live backend status,
 *   used together with `stopWhenStatus` to retire the timer.
 * @param {string[]} [options.stopWhenStatus] - statuses that end automatic refresh.
 *   Polling is a safety net for a live request; once the enquiry reaches one of
 *   these the server will never report a further change on its own, so the timer
 *   is retired. The socket stays connected and a manual reload still works.
 * @param {boolean} [options.paused=false] - suspend ALL automatic refreshes.
 *   The page sets this while its own primary read is failing (404 / 401 / 429).
 *   A page that cannot read the enquiry must not keep asking for it: that is what
 *   turns one broken tab into a request storm that rate-limits every OTHER
 *   customer on the same address. Only a successful read or an explicit user
 *   action restarts it.
 * @returns {{connected:boolean, degraded:boolean, lastEventAt:Date|null}}
 */
export function useEnquiryRealtime({
  enquiryIdOrNumber,
  role = 'customer',
  enabled = true,
  onUpdate,
  refetch,
  currentStatus,
  stopWhenStatus = [],
  paused = false,
} = {}) {
  const [connected, setConnected] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [lastEventAt, setLastEventAt] = useState(null);

  const socketRef = useRef(null);
  // Keep the latest callbacks in refs so re-renders never tear down the socket.
  const onUpdateRef = useRef(onUpdate);
  const refetchRef = useRef(refetch);
  // The caller re-renders with the fresh backend status on every refetch, so the
  // polling timer reads it through a ref instead of being torn down and rebuilt.
  const latestStatusRef = useRef(currentStatus);
  const stopWhenRef = useRef(stopWhenStatus);
  const pausedRef = useRef(paused);
  onUpdateRef.current = onUpdate;
  refetchRef.current = refetch;
  latestStatusRef.current = currentStatus;
  stopWhenRef.current = stopWhenStatus;
  pausedRef.current = paused;

  // Timestamp of the last socket-driven re-read, used to coalesce bursts.
  const lastSocketRefetchAt = useRef(0);

  // In-flight AbortController: the single guard against overlapping refetches.
  // Also aborted on unmount / effect teardown so stale reads cannot land.
  const refetchAbortControllerRef = useRef(null);

  /** Run a re-read, guarded against overlapping in-flight requests. */
  const doRefetch = useCallback(async () => {
    if (pausedRef.current) return;
    // A request is already in flight — skip this tick/event instead of stacking
    // another copy of the same read behind it.
    if (refetchAbortControllerRef.current) return;
    if (!refetchRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const controller = new AbortController();
    refetchAbortControllerRef.current = controller;
    try {
      await refetchRef.current({ signal: controller.signal });
    } catch (err) {
      // A failed poll is not user-facing; the next tick retries.
      // Aborted/cancelled requests are expected teardown, never surfaced.
      const cancelled =
        controller.signal.aborted ||
        err?.name === 'AbortError' ||
        err?.name === 'CanceledError' ||
        err?.code === 'ERR_CANCELED';
      if (!cancelled) {
        // Intentionally swallowed: automatic refresh retries on the next tick.
      }
    } finally {
      if (refetchAbortControllerRef.current === controller) {
        refetchAbortControllerRef.current = null;
      }
    }
  }, []);

  /**
   * A re-read triggered by a push event.
   *
   * Two guards, both about never turning one server-side change into many client
   * requests:
   *   1. `paused` / hidden tab — do not fetch in the background.
   *   2. Coalescing — events arriving within SOCKET_REFETCH_COALESCE_MS of the
   *      previous one are folded into that single re-read.
   */
  const doEventRefetch = useCallback(() => {
    if (pausedRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastSocketRefetchAt.current < SOCKET_REFETCH_COALESCE_MS) return;
    lastSocketRefetchAt.current = now;
    doRefetch();
  }, [doRefetch]);

  useEffect(() => {
    if (!enabled) return undefined;

    const userToken = localStorage.getItem('token');
    const enquiryToken = enquiryIdOrNumber
      ? getStoredEnquiryToken(enquiryIdOrNumber)
      : null;

    // ── Polling fallback / background refresh ──────────────────────────
    // One recursive timeout (never setInterval) so ticks cannot overlap even
    // when a read is slow, and hidden tabs are fully suspended.
    let socket = null;
    let connectedNow = false;
    let timer = null;
    let active = true;

    const isTerminal = () =>
      Array.isArray(stopWhenRef.current) &&
      stopWhenRef.current.includes(latestStatusRef.current);

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!active) return;
      // A terminal enquiry will not change again, so the safety net retires.
      // Socket pushes and manual reloads still work after this.
      if (isTerminal()) return;
      // Hidden tab: pause polling entirely; visibilitychange resumes it.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const delay = connectedNow ? POLL_ACTIVE_MS : POLL_DEGRADED_MS;
      timer = setTimeout(async () => {
        timer = null;
        if (!active || isTerminal()) return;
        // The page's own read is failing — skip this tick without cancelling
        // the loop, so automatic refresh resumes once a read succeeds again.
        if (pausedRef.current) {
          scheduleNext();
          return;
        }
        if (document.visibilityState === 'visible') {
          await doRefetch();
        }
        scheduleNext();
      }, delay);
    };

    // A socket with no credential is rejected by the server handshake, so do
    // not open one at all — polling (degraded cadence) is the fallback.
    if (!userToken && !enquiryToken) {
      setDegraded(true);
    } else {
      try {
        socket = io(resolveSocketOrigin() || window.location.origin, {
          auth: { token: userToken || enquiryToken },
          transports: ['websocket', 'polling'],
          reconnectionDelay: 1000,
          reconnectionDelayMax: 8000,
          reconnectionAttempts: 10,
        });
        socketRef.current = socket;
      } catch {
        socket = null;
        setDegraded(true);
      }
    }

    const handleEvent = (payload) => {
      setLastEventAt(new Date());
      onUpdateRef.current?.(payload);
      // The push payload is a summary; re-read for the full, authoritative
      // state so the page never renders a partially-updated card. Coalesced, so
      // one admin action that emits several events costs one round trip.
      doEventRefetch();
    };

    if (socket) {
      socket.on('connect', () => {
        connectedNow = true;
        setConnected(true);
        setDegraded(false);
        // Request the rooms this principal is entitled to. The server decides
        // what is actually granted; a rejected request simply joins nothing.
        if (role === 'admin') {
          socket.emit('enquiry:subscribe', {});
        } else if (enquiryIdOrNumber) {
          socket.emit('enquiry:subscribe', { enquiryIds: [enquiryIdOrNumber] });
        }
        scheduleNext();
      });

      socket.on('disconnect', () => {
        connectedNow = false;
        setConnected(false);
        setDegraded(true);
        scheduleNext();
      });

      socket.on('connect_error', () => {
        connectedNow = false;
        setConnected(false);
        setDegraded(true);
        scheduleNext();
      });

      ENQUIRY_EVENTS.forEach((evt) => socket.on(evt, handleEvent));
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        // Background tabs do not poll, even while the socket is down.
        clearTimer();
        return;
      }
      if (!active || isTerminal()) return;
      if (!pausedRef.current) {
        // Coming back to the tab: catch up immediately, then resume the timer.
        doRefetch();
      }
      scheduleNext();
    };

    document.addEventListener('visibilitychange', onVisibility);
    // Safety net: always poll (active cadence with socket, degraded without) so
    // a silently dead socket cannot freeze the UI.
    scheduleNext();

    return () => {
      active = false;
      clearTimer();
      document.removeEventListener('visibilitychange', onVisibility);
      // Abort any in-flight refetch so stale responses cannot land after teardown.
      if (refetchAbortControllerRef.current) {
        refetchAbortControllerRef.current.abort();
        refetchAbortControllerRef.current = null;
      }
      if (socket) {
        ENQUIRY_EVENTS.forEach((evt) => socket.off(evt, handleEvent));
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [enabled, enquiryIdOrNumber, role, doRefetch, doEventRefetch]);

  return { connected, degraded, lastEventAt };
}

/**
 * A minimal socket for the admin enquiries table: it does not need a per-enquiry
 * refetch, just "something changed, reload the list".
 */
export function useAdminEnquiryRealtime({ enabled = true, onChanged } = {}) {
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onChanged);
  handlerRef.current = onChanged;

  useEffect(() => {
    const userToken = localStorage.getItem('token');
    if (!enabled || !userToken) return undefined;

    let socket;
    try {
      socket = io(resolveSocketOrigin() || window.location.origin, {
        auth: { token: userToken },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 10,
      });
    } catch {
      return undefined;
    }

    const onAny = () => handlerRef.current?.();
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('enquiry:subscribe', {});
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    [
      'enquiry:created',
      'enquiry:updated',
      'quote:created',
      'quote:ready',
      'customer:accepted',
      'customer:rejected',
      'booking:confirmed',
      'booking:cancelled',
      'driver:reassignment_requested',
      'driver:issue_reported',
    ].forEach((evt) => socket.on(evt, onAny));

    return () => {
      socket.disconnect();
    };
  }, [enabled]);

  return { connected };
}

/**
 * Small helper for pages that only want a status poll without any socket
 * complexity (e.g. a lightweight widget).
 */
export function useEnquiryStatusPoll(enquiryIdOrNumber, intervalMs = 20000, enabled = true) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled || !enquiryIdOrNumber) return undefined;
    let cancelled = false;

    const load = async () => {
      try {
        const { data } = await api.get(
          `/enquiries/${encodeURIComponent(enquiryIdOrNumber)}/status`,
          {
            headers: (() => {
              const token = getStoredEnquiryToken(enquiryIdOrNumber);
              return token ? { 'X-Enquiry-Token': token } : {};
            })(),
          }
        );
        if (!cancelled) {
          setStatus(data.data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err);
      }
    };

    load();
    const timer = setInterval(load, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enquiryIdOrNumber, intervalMs, enabled]);

  return { status, error };
}

export default useEnquiryRealtime;
