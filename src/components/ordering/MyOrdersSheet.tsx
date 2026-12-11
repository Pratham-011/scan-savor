/**
 * "My orders" on the public menu: the customer types their mobile number and sees their past and
 * current orders at this restaurant, with live status for orders still in progress.
 *
 * The server returns only a summary for a number (anyone can type any number). The full tracking
 * page, with the order code, opens only for orders placed on this phone (remembered below).
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import { publicOrderApi, OrderApiError, type MyOrderSummary, type OrderStatus, type OrderType, type PublicOrder } from '@/lib/api';
import { CUSTOMER_STATUS_TEXT, ORDER_TYPE_LABEL, STATUS_LABEL, isFinal, rupees } from '@/lib/orderLabels';

// ---------------------------------------------------------------- orders placed on this phone

type Remembered = { id: string; token: string; number: number; type: OrderType; total: number; createdAt: string; menuUrl: string };

const KEEP_DAYS = 60;
const KEEP_MAX = 30;
const SAVED_CUSTOMER_KEY = 'oneqr-customer'; // written by CheckoutSheet
const storeKey = (slug: string) => `oneqr-my-orders:${slug}`;

export const rememberedOrders = (slug: string): Remembered[] => {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey(slug)) || '[]') as Remembered[];
    const since = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
    return Array.isArray(list) ? list.filter((o) => o && o.token && new Date(o.createdAt).getTime() > since) : [];
  } catch {
    return [];
  }
};

/** Call when an order is placed, so this phone can open its tracking page later. */
export const rememberMyOrder = (slug: string, order: PublicOrder) => {
  try {
    const entry: Remembered = {
      id: order.id,
      token: order.token,
      number: order.number,
      type: order.type,
      total: order.total,
      createdAt: order.createdAt,
      menuUrl: window.location.pathname + window.location.search, // the QR the order came from
    };
    const list = [entry, ...rememberedOrders(slug).filter((o) => o.id !== order.id)].slice(0, KEEP_MAX);
    localStorage.setItem(storeKey(slug), JSON.stringify(list));
  } catch { /* storage not available */ }
};

/** The menu link (with the same QR type) an order on this phone was placed from. */
export const menuUrlForOrder = (slug: string, token: string) =>
  rememberedOrders(slug).find((o) => o.token === token)?.menuUrl || `/menu/${slug}`;

export const withMyOrders = (menuUrl: string) => `${menuUrl}${menuUrl.includes('?') ? '&' : '?'}myorders=1`;

// ---------------------------------------------------------------- display helpers

const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const clock = (d: Date) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(d);

const stepsFor = (type: OrderType): OrderStatus[] =>
  type === 'delivery' ? ['placed', 'accepted', 'preparing', 'out_for_delivery', 'completed'] : ['placed', 'accepted', 'preparing', 'ready', 'completed'];

const readyAround = (o: MyOrderSummary) => {
  if (!o.prepMinutes || !['accepted', 'preparing'].includes(o.status)) return '';
  const accepted = o.history.find((h) => h.status === 'accepted');
  if (!accepted) return '';
  return `Should be ready around ${clock(new Date(new Date(accepted.at).getTime() + o.prepMinutes * 60000))}`;
};

const statusTone = (s: OrderStatus) =>
  s === 'completed' ? 'bg-emerald-500/15 text-emerald-700'
    : s === 'rejected' || s === 'cancelled' ? 'bg-red-500/10 text-red-600'
      : 'bg-[var(--menu-soft)] text-[var(--menu-primary)]';

function Progress({ order }: { order: MyOrderSummary }) {
  const steps = stepsFor(order.type);
  const reached = new Set(order.history.map((h) => h.status));
  reached.add(order.status);
  return (
    <div className="mt-3 flex items-center gap-1" aria-hidden>
      {steps.map((s, i) => (
        <div key={s} className={`h-1.5 flex-1 rounded-full ${reached.has(s) || steps.indexOf(order.status) >= i ? 'bg-[var(--menu-primary)]' : 'bg-[var(--menu-border)]'}`} />
      ))}
    </div>
  );
}

function OrderRow({ order, slug, token }: { order: MyOrderSummary; slug: string; token?: string }) {
  const open = !isFinal(order.status);
  const items = order.items.map((i) => `${i.quantity} × ${i.name}${i.options ? ` (${i.options})` : ''}`).join(', ');
  return (
    <div className="rounded-2xl border border-[var(--menu-border)] bg-[var(--menu-surface)] p-4" data-testid="my-order">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            Order #{order.number} <span className="font-normal text-[var(--menu-muted)]">· {ORDER_TYPE_LABEL[order.type]}{order.table ? ` · Table ${order.table}` : ''}</span>
          </p>
          <p className="text-xs text-[var(--menu-muted)]">{when(order.createdAt)} · {rupees(order.total)}</p>
        </div>
        <span className={`flex-shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusTone(order.status)}`} data-testid="my-order-status">
          {STATUS_LABEL[order.status]}
        </span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-[var(--menu-muted)]">{items}</p>
      {open && (
        <>
          <Progress order={order} />
          <p className="mt-2 text-sm font-medium">{CUSTOMER_STATUS_TEXT[order.status]}</p>
          {readyAround(order) && <p className="text-xs text-[var(--menu-muted)]">{readyAround(order)}</p>}
        </>
      )}
      {order.reason && (order.status === 'rejected' || order.status === 'cancelled') && (
        <p className="mt-2 text-xs text-[var(--menu-muted)]">{order.reason}</p>
      )}
      {token && (
        <Link to={`/order/${slug}/${token}`} className="mt-3 flex items-center justify-between rounded-xl bg-[var(--menu-soft)] px-3 py-2 text-sm font-semibold text-[var(--menu-primary)]" data-testid="my-order-track">
          {open ? 'Track this order' : 'View order details'}
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the sheet

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  restaurantName?: string;
  style?: CSSProperties;
}

const REFRESH_MS = 15000;

export default function MyOrdersSheet({ open, onOpenChange, slug, restaurantName, style }: Props) {
  const [phone, setPhone] = useState('');
  const [searched, setSearched] = useState(''); // the number the list below is for
  const [orders, setOrders] = useState<MyOrderSummary[] | null>(null);
  const [days, setDays] = useState(180);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [local, setLocal] = useState<Remembered[]>([]);

  const lookup = useCallback(async (number: string, quiet = false) => {
    if (!quiet) { setBusy(true); setError(''); }
    try {
      const res = await publicOrderApi.myOrders(slug, number);
      setOrders(res.orders);
      setDays(res.days);
      setSearched(number);
      try {
        const saved = JSON.parse(localStorage.getItem(SAVED_CUSTOMER_KEY) || '{}');
        if (!saved.phone) localStorage.setItem(SAVED_CUSTOMER_KEY, JSON.stringify({ ...saved, phone: number }));
      } catch { /* storage not available */ }
    } catch (err) {
      if (!quiet) setError(err instanceof OrderApiError ? err.message : 'Could not load your orders. Please try again.');
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [slug]);

  // On open: fill in the number used for the last order on this phone and look it up straight away.
  useEffect(() => {
    if (!open) return;
    setLocal(rememberedOrders(slug));
    let saved = '';
    try { saved = JSON.parse(localStorage.getItem(SAVED_CUSTOMER_KEY) || '{}').phone || ''; } catch { /* storage not available */ }
    if (saved) {
      setPhone((p) => p || saved);
      if (!searched) lookup(saved);
    }
  }, [open, slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep orders in progress up to date while the sheet is open.
  const hasOpen = !!orders?.some((o) => !isFinal(o.status));
  useEffect(() => {
    if (!open || !searched || !hasOpen) return;
    const t = setInterval(() => lookup(searched, true), REFRESH_MS);
    return () => clearInterval(t);
  }, [open, searched, hasOpen, lookup]);

  const tokens = useMemo(() => new Map(local.map((o) => [o.id, o.token])), [local]);
  const current = (orders || []).filter((o) => !isFinal(o.status));
  const past = (orders || []).filter((o) => isFinal(o.status));
  // Orders placed on this phone without this number (for example dine-in without a number).
  const onlyHere = local.filter((o) => !(orders || []).some((x) => x.id === o.id)).slice(0, 5);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) { setError('Please enter a valid 10-digit mobile number.'); return; }
    lookup(digits);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92vh] rounded-t-[28px] border-t border-[var(--menu-border)] bg-[var(--menu-surface)] text-[var(--menu-text)]" style={style} data-testid="my-orders">
        <div className="space-y-4 overflow-y-auto px-4 pb-8 pt-3 sm:px-6">
          <div className="text-center">
            <DrawerTitle className="font-display text-2xl font-semibold">My orders</DrawerTitle>
            <DrawerDescription className="mt-1 text-sm text-[var(--menu-muted)]">
              Enter the mobile number you ordered with{restaurantName ? ` at ${restaurantName}` : ''} to see your current and past orders.
            </DrawerDescription>
          </div>

          <form onSubmit={submit} className="flex gap-2">
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile number"
              className="h-12 min-w-0 flex-1 rounded-xl border border-[var(--menu-border)] bg-[var(--menu-surface)] px-4 text-base outline-none focus:border-[var(--menu-primary)]"
              data-testid="my-orders-phone"
            />
            <button type="submit" disabled={busy} className="h-12 flex-shrink-0 rounded-xl bg-[var(--menu-primary)] px-5 font-semibold text-white disabled:opacity-60" data-testid="my-orders-find">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Show'}
            </button>
          </form>
          {error && <p className="text-sm text-red-600" data-testid="my-orders-error">{error}</p>}

          {orders && (
            <div className="space-y-5">
              {current.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--menu-muted)]">In progress</h3>
                    <button type="button" onClick={() => lookup(searched)} className="flex items-center gap-1 text-xs font-medium text-[var(--menu-primary)]">
                      <RefreshCw className="h-3.5 w-3.5" /> Refresh
                    </button>
                  </div>
                  {current.map((o) => <OrderRow key={o.id} order={o} slug={slug} token={tokens.get(o.id)} />)}
                </section>
              )}
              {past.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--menu-muted)]">Past orders</h3>
                  {past.map((o) => <OrderRow key={o.id} order={o} slug={slug} token={tokens.get(o.id)} />)}
                </section>
              )}
              {orders.length === 0 && (
                <p className="rounded-2xl border border-dashed border-[var(--menu-border)] p-6 text-center text-sm text-[var(--menu-muted)]" data-testid="my-orders-empty">
                  No orders with {searched} in the last {days} days.
                </p>
              )}
            </div>
          )}

          {onlyHere.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--menu-muted)]">Ordered on this phone</h3>
              {onlyHere.map((o) => (
                <Link key={o.id} to={`/order/${slug}/${o.token}`} className="flex items-center justify-between rounded-2xl border border-[var(--menu-border)] p-4" data-testid="my-orders-local">
                  <span>
                    <span className="block font-semibold">Order #{o.number} · {ORDER_TYPE_LABEL[o.type]}</span>
                    <span className="block text-xs text-[var(--menu-muted)]">{when(o.createdAt)} · {rupees(o.total)}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-[var(--menu-muted)]" />
                </Link>
              ))}
            </section>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
