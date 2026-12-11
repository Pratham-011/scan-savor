import { Outlet, Navigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardSidebar } from './DashboardSidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { BellRing } from 'lucide-react';
import { orderApi, getResolvedBaseUrl } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { onPushMessage, refreshOrderAlerts, ORDERS_CHANGED_EVENT, ORDERS_LOCAL_CHANGE_EVENT } from '@/lib/orderAlerts';
import { ringOnce, unlockOrderSound } from '@/lib/orderRing';
import { ORDER_TYPE_LABEL, rupees } from '@/lib/orderLabels';

const RING_REPEAT_MS = 3500;
const POLL_MS = 30000;

export function DashboardLayout() {
  const { user, isLoading } = useAuth();
  const isMobile = useIsMobile();
  const location = useLocation();
  const { toast } = useToast();
  const seenOrderIds = useRef<Set<string>>(new Set());
  const hasLoadedOnce = useRef(false);
  const ringIntervalRef = useRef<number | null>(null);
  const [waitingCount, setWaitingCount] = useState(0);

  const stopRinging = useCallback(() => {
    if (ringIntervalRef.current !== null) {
      window.clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  const startRinging = useCallback(() => {
    if (ringIntervalRef.current !== null) return;
    ringOnce();
    ringIntervalRef.current = window.setInterval(ringOnce, RING_REPEAT_MS);
  }, []);

  // Browsers allow sound only after the first tap or key press on the page.
  useEffect(() => {
    const unlock = () => { void unlockOrderSound(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const checkOrders = useCallback(async (notify: boolean) => {
    try {
      const { orders } = await orderApi.list('active');
      const waiting = orders.filter(order => order.status === 'placed');
      const fresh = waiting.filter(order => !seenOrderIds.current.has(order._id));
      if (notify && hasLoadedOnce.current && fresh.length > 0) {
        const first = fresh[0];
        toast({
          title: `New ${ORDER_TYPE_LABEL[first.type].toLowerCase()} order #${first.number}`,
          description: `${first.table?.label ? `Table ${first.table.label} · ` : ''}${rupees(first.total)}`,
        });
      }
      orders.forEach(order => seenOrderIds.current.add(order._id));
      hasLoadedOnce.current = true;
      setWaitingCount(waiting.length);
      // Keep ringing for as long as any order waits to be accepted or rejected.
      if (waiting.length > 0) startRinging();
      else stopRinging();
    } catch {
      /* no restaurant yet, or offline: try again on the next tick */
    }
  }, [startRinging, stopRinging, toast]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const refresh = (notify: boolean) => {
      if (!active) return;
      void checkOrders(notify);
      window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));
    };

    void checkOrders(false);
    void refreshOrderAlerts();
    const interval = window.setInterval(() => refresh(true), POLL_MS);

    const token = localStorage.getItem('authToken');
    const socket = token ? io(getResolvedBaseUrl(), { transports: ['websocket'], auth: { token } }) : null;
    socket?.on('order:new', () => refresh(true));
    socket?.on('order:update', () => refresh(false));
    socket?.on('order:reminder', () => refresh(false));
    socket?.on('connect', () => refresh(true)); // catch up after a reconnect

    const offPush = onPushMessage(() => refresh(true));
    const onLocalChange = () => { void checkOrders(false); };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(true); };
    window.addEventListener(ORDERS_LOCAL_CHANGE_EVENT, onLocalChange);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.clearInterval(interval);
      socket?.disconnect();
      offPush();
      window.removeEventListener(ORDERS_LOCAL_CHANGE_EVENT, onLocalChange);
      document.removeEventListener('visibilitychange', onVisible);
      stopRinging();
    };
  }, [checkOrders, stopRinging, user]);

  // Show the waiting count in the browser tab title.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = waitingCount > 0 ? `(${waitingCount}) ${base}` : base;
  }, [waitingCount]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col md:flex-row w-full">
        {/* Sidebar skeleton */}
        <div className="hidden md:block w-64 border-r border-border p-4 space-y-4">
          <Skeleton className="h-8 w-32 mb-6" />
          {[1, 2, 3, 4, 5].map(i => (
            <Skeleton key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
        {/* Content skeleton */}
        <div className="flex-1 p-6 lg:p-8 space-y-6">
          <div className="flex justify-between items-center">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row w-full">
      <DashboardSidebar />
      <main 
        className={cn(
          "flex-1 p-4 sm:p-6 lg:p-8 w-full min-w-0",
          !isMobile && "md:ml-64"
        )}
      >
        {waitingCount > 0 && !location.pathname.startsWith('/dashboard/orders') && (
          <Link
            to="/dashboard/orders"
            className="mb-4 flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm font-semibold text-amber-700 dark:text-amber-300 animate-pulse"
          >
            <BellRing className="h-5 w-5 shrink-0" />
            {waitingCount === 1 ? '1 new order is waiting' : `${waitingCount} new orders are waiting`}. Tap to open orders.
          </Link>
        )}
        <Outlet />
      </main>
    </div>
  );
}
