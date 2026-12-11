import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, ChefHat, Clock, IndianRupee, PauseCircle, RefreshCcw, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { orderApi, type OrderingSettings, type ShopOrder } from '@/lib/api';
import { rupees } from '@/lib/orderLabels';
import { OrderCard, type StatusUpdate } from '@/components/ordering/OrderCard';
import { OrderSettingsDialog, withDefaults } from '@/components/ordering/OrderSettingsDialog';
import { OrderAlertsPanel } from '@/components/ordering/OrderAlertsPanel';
import { ORDERS_CHANGED_EVENT, ORDERS_LOCAL_CHANGE_EVENT } from '@/lib/orderAlerts';

type View = 'active' | 'today' | 'all';

const ORDER_OF_STATUS: Record<string, number> = { placed: 0, accepted: 1, preparing: 1, ready: 2, out_for_delivery: 2 };

export default function Orders() {
  const { toast } = useToast();
  const [view, setView] = useState<View>('active');
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [settings, setSettings] = useState<OrderingSettings | null>(null);
  const [slug, setSlug] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const viewRef = useRef(view);
  viewRef.current = view;

  const loadOrders = useCallback(async (quiet = false) => {
    if (!quiet) setIsRefreshing(true);
    const asked = viewRef.current;
    try {
      const res = await orderApi.list(asked);
      if (viewRef.current === asked) setOrders(res.orders);
    } catch (err) {
      if (!quiet) toast({ title: 'Could not load orders', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setIsRefreshing(false);
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    orderApi.getSettings()
      .then((r) => {
        setSettings(withDefaults(r.ordering));
        setSlug(r.slug || '');
      })
      .catch(() => setSettings(withDefaults(null)));
  }, []);

  useEffect(() => {
    setIsLoading(true);
    void loadOrders(true);
  }, [view, loadOrders]);

  // The dashboard layout listens to the server (socket, push, polling) and tells us when to reload.
  useEffect(() => {
    const reload = () => { void loadOrders(true); };
    window.addEventListener(ORDERS_CHANGED_EVENT, reload);
    const tick = window.setInterval(() => setNow(Date.now()), 30000);
    return () => {
      window.removeEventListener(ORDERS_CHANGED_EVENT, reload);
      window.clearInterval(tick);
    };
  }, [loadOrders]);

  const replaceOrder = (updated: ShopOrder) => {
    setOrders((current) => {
      const stillShown = view !== 'active' || !['completed', 'rejected', 'cancelled'].includes(updated.status);
      return stillShown ? current.map((o) => (o._id === updated._id ? updated : o)) : current.filter((o) => o._id !== updated._id);
    });
    window.dispatchEvent(new Event(ORDERS_LOCAL_CHANGE_EVENT)); // stop the ring at once if nothing is waiting
  };

  const handleStatus = async (order: ShopOrder, update: StatusUpdate) => {
    try {
      const { order: updated } = await orderApi.updateStatus(order._id, update);
      replaceOrder(updated);
    } catch (err) {
      toast({ title: 'Could not update the order', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
      void loadOrders(true);
      throw err;
    }
  };

  const handlePayment = async (order: ShopOrder, status: 'paid' | 'failed') => {
    try {
      const { order: updated } = await orderApi.markPayment(order._id, status);
      replaceOrder(updated);
    } catch (err) {
      toast({ title: 'Could not update the payment', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    }
  };

  const saveSettings = async (next: OrderingSettings) => {
    const r = await orderApi.saveSettings(next);
    setSettings(withDefaults(r.ordering));
    toast({ title: 'Order settings saved' });
  };

  const toggleAccepting = async (accepting: boolean) => {
    if (!settings) return;
    try {
      await saveSettings({ ...settings, acceptingOrders: accepting });
    } catch (err) {
      toast({ title: 'Could not change this', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    }
  };

  const sorted = useMemo(() => {
    if (view !== 'active') return orders;
    // New orders first, then the ones in the kitchen, then the ones waiting to be handed over; oldest first within each.
    return [...orders].sort((a, b) => (ORDER_OF_STATUS[a.status] ?? 3) - (ORDER_OF_STATUS[b.status] ?? 3) || a.createdAt.localeCompare(b.createdAt));
  }, [orders, view]);

  const summary = useMemo(() => {
    const counted = orders.filter((o) => !['rejected', 'cancelled'].includes(o.status));
    return {
      waiting: orders.filter((o) => o.status === 'placed').length,
      inKitchen: orders.filter((o) => ['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)).length,
      sales: counted.filter((o) => o.status === 'completed').reduce((sum, o) => sum + o.total, 0),
    };
  }, [orders]);

  const menuLink = slug ? `${window.location.origin}/menu/${slug}` : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Orders</h1>
          <p className="text-sm text-muted-foreground">Dine-in, takeaway and delivery orders from your QR menu.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {settings?.enabled && (
            <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium">
              <Switch checked={settings.acceptingOrders} onCheckedChange={toggleAccepting} />
              {settings.acceptingOrders ? 'Accepting orders' : 'Orders paused'}
            </label>
          )}
          <Button variant="outline" onClick={() => setSettingsOpen(true)} disabled={!settings}>
            <Settings2 className="mr-2 h-4 w-4" /> Order settings
          </Button>
          <Button variant="outline" size="icon" onClick={() => loadOrders()} disabled={isRefreshing} aria-label="Refresh">
            <RefreshCcw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {settings && !settings.enabled && (
        <div className="glass flex flex-col gap-3 rounded-2xl border border-primary/30 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-semibold">Ordering is off</div>
            <p className="text-sm text-muted-foreground">Turn it on so customers can order dine-in, takeaway or delivery straight from your QR menu.</p>
          </div>
          <Button data-testid="ordering-setup" onClick={() => setSettingsOpen(true)}>Set up ordering</Button>
        </div>
      )}
      {settings?.enabled && !settings.acceptingOrders && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <PauseCircle className="h-5 w-5 shrink-0 text-amber-600" />
          Orders are paused. Customers can see the menu but cannot place orders until you switch “Accepting orders” back on.
        </div>
      )}
      {settings?.enabled && menuLink && (
        <p className="text-xs text-muted-foreground">
          Customers order from <a className="font-medium text-primary hover:underline" href={menuLink} target="_blank" rel="noreferrer">{menuLink}</a> or any of your table QR codes (table QR codes allow dine-in).
        </p>
      )}

      <OrderAlertsPanel />

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard icon={BellRing} label="Waiting to accept" value={summary.waiting} highlight={summary.waiting > 0} />
        <SummaryCard icon={ChefHat} label="In progress" value={summary.inKitchen} />
        <SummaryCard icon={IndianRupee} label={view === 'active' ? 'Completed (shown)' : 'Completed sales'} value={rupees(summary.sales)} />
      </div>

      <Tabs value={view} onValueChange={(v) => setView(v as View)}>
        <TabsList>
          <TabsTrigger value="active">Active</TabsTrigger>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="glass rounded-2xl p-10 text-center">
          <Clock className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <h2 className="font-semibold">{view === 'active' ? 'No open orders' : 'No orders here yet'}</h2>
          <p className="text-sm text-muted-foreground">New orders appear here straight away and this page rings until you accept them.</p>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((order) => (
            <OrderCard key={order._id} order={order} now={now} onStatus={handleStatus} onPayment={handlePayment} />
          ))}
        </div>
      )}

      {settings && <OrderSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onSave={saveSettings} />}
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, highlight }: { icon: typeof BellRing; label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className={cn('glass rounded-2xl p-4', highlight && 'ring-2 ring-amber-500')}>
      <div className="flex items-center gap-3">
        <div className={cn('rounded-xl p-2', highlight ? 'bg-amber-500/15 text-amber-600' : 'bg-primary/10 text-primary')}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-xl font-bold">{value}</div>
        </div>
      </div>
    </div>
  );
}
