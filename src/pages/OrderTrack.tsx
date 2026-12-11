/**
 * Customer's order tracking page: /order/:slug/:token
 * Shows the order code, live status, items, and lets the customer pay by UPI or cancel before acceptance.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { menuUrlForOrder, withMyOrders } from '@/components/ordering/MyOrdersSheet';
import { CheckCircle2, ChefHat, Clock, Copy, Loader2, Phone, Bike, ShoppingBag, UtensilsCrossed, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { publicOrderApi, OrderApiError, type PublicOrder, type OrderStatus } from '@/lib/api';
import { CUSTOMER_STATUS_TEXT, ORDER_TYPE_LABEL, PAYMENT_LABEL, isFinal, lineDetail, rupees, upiLink } from '@/lib/orderLabels';
import { cn } from '@/lib/utils';

const POLL_MS = 6000;

const steps = (type: PublicOrder['type']): OrderStatus[] =>
  type === 'delivery'
    ? ['placed', 'accepted', 'preparing', 'out_for_delivery', 'completed']
    : ['placed', 'accepted', 'preparing', 'ready', 'completed'];

const STEP_LABEL: Partial<Record<OrderStatus, string>> = {
  placed: 'Placed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'On the way',
  completed: 'Done',
};

export default function OrderTrack() {
  const { slug = '', token = '' } = useParams();
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState('');
  const [utr, setUtr] = useState('');
  const [utrError, setUtrError] = useState('');
  const [busy, setBusy] = useState<'' | 'pay' | 'cancel'>('');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();

  const load = useCallback(async () => {
    try {
      const { order } = await publicOrderApi.get(slug, token);
      setOrder(order);
      setError('');
    } catch (err) {
      if (err instanceof OrderApiError && err.status === 404) setError('We could not find this order. Please check the link.');
      else if (!order) setError('Could not load your order. Please check your internet connection.');
    }
  }, [slug, token, order]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, token]);

  // Keep the status fresh until the order is finished.
  useEffect(() => {
    if (order && isFinal(order.status) && order.payment.status !== 'claimed') return;
    timer.current = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, POLL_MS);
    return () => window.clearInterval(timer.current);
  }, [order, load]);

  const submitUtr = async () => {
    setUtrError('');
    const ref = utr.replace(/\s/g, '');
    if (!/^\d{12}$/.test(ref)) {
      setUtrError('Enter the 12-digit UPI reference number (UTR) from your payment app.');
      return;
    }
    setBusy('pay');
    try {
      setOrder((await publicOrderApi.submitPayment(slug, token, ref)).order);
    } catch (err) {
      setUtrError(err instanceof Error ? err.message : 'Could not send. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const cancel = async () => {
    if (!window.confirm('Cancel this order?')) return;
    setBusy('cancel');
    try {
      setOrder((await publicOrderApi.cancel(slug, token)).order);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Could not cancel. Please call the restaurant.');
    } finally {
      setBusy('');
    }
  };

  if (error && !order) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fff8f4] p-6 text-center">
        <div>
          <XCircle className="mx-auto mb-3 h-10 w-10 text-[#b34b39]" />
          <p className="font-semibold text-[#221a11]">{error}</p>
        </div>
      </div>
    );
  }
  if (!order) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fff8f4]">
        <Loader2 className="h-8 w-8 animate-spin text-[#855300]" />
      </div>
    );
  }

  const r = order.restaurant;
  const flow = steps(order.type);
  const reached = Math.max(0, flow.indexOf(order.status));
  const failed = order.status === 'rejected' || order.status === 'cancelled';
  const needsPayment = order.payment.method === 'online' && ['pending', 'failed'].includes(order.payment.status) && !failed && !!r?.upiId;
  const TypeIcon = order.type === 'delivery' ? Bike : order.type === 'takeaway' ? ShoppingBag : UtensilsCrossed;

  return (
    <div className="min-h-screen bg-[#fff8f4] pb-10 text-[#221a11]">
      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">
        {/* Header */}
        <div className="flex items-center gap-3">
          {r?.logo && <img src={r.logo} alt="" className="h-12 w-12 rounded-xl object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold">{r?.name || 'Your order'}</p>
            <p className="flex items-center gap-1.5 text-sm text-[#5d4a38]">
              <TypeIcon className="h-4 w-4" />
              {ORDER_TYPE_LABEL[order.type]}{order.table ? ` · Table ${order.table.label}` : ''} · Order #{order.number}
            </p>
          </div>
        </div>

        {/* Status */}
        <div className={cn('rounded-2xl border p-5', failed ? 'border-[#b34b39]/30 bg-[#f8e3df]' : 'border-[#e6cdb7] bg-white')}>
          <div className="flex items-start gap-3">
            {failed ? <XCircle className="h-7 w-7 flex-shrink-0 text-[#b34b39]" />
              : order.status === 'completed' ? <CheckCircle2 className="h-7 w-7 flex-shrink-0 text-[#2f7a34]" />
              : order.status === 'placed' ? <Clock className="h-7 w-7 flex-shrink-0 animate-pulse text-[#855300]" />
              : <ChefHat className="h-7 w-7 flex-shrink-0 text-[#855300]" />}
            <div>
              <p className="text-lg font-bold leading-snug">{CUSTOMER_STATUS_TEXT[order.status]}</p>
              {order.status === 'accepted' && order.prepMinutes && <p className="text-sm text-[#5d4a38]">Ready in about {order.prepMinutes} minutes</p>}
              {failed && order.reason && <p className="mt-1 text-sm text-[#9c2f2f]">{order.reason}</p>}
              {order.status === 'placed' && <p className="mt-1 text-sm text-[#5d4a38]">This page updates by itself. Keep it open.</p>}
            </div>
          </div>
          {!failed && (
            <div className="mt-5 flex items-center">
              {flow.map((s, i) => (
                <div key={s} className="flex flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <div className={cn('h-1 flex-1', i === 0 ? 'bg-transparent' : i <= reached ? 'bg-[#855300]' : 'bg-[#e6cdb7]')} />
                    <div className={cn('h-3.5 w-3.5 flex-shrink-0 rounded-full', i <= reached ? 'bg-[#855300]' : 'bg-[#e6cdb7]')} />
                    <div className={cn('h-1 flex-1', i === flow.length - 1 ? 'bg-transparent' : i < reached ? 'bg-[#855300]' : 'bg-[#e6cdb7]')} />
                  </div>
                  <span className={cn('mt-1.5 text-[10px] font-semibold', i <= reached ? 'text-[#855300]' : 'text-[#5d4a38]/70')}>{STEP_LABEL[s]}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Order code: takeaway and delivery only. Dine-in is served at the table. */}
        {!failed && order.type !== 'dine_in' && order.otp && (
          <div className="rounded-2xl border-2 border-dashed border-[#855300]/40 bg-[#fff1e5] p-5 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#5d4a38]">Your order code</p>
            <p className="my-1 font-mono text-5xl font-bold tracking-[0.35em] text-[#855300]" data-testid="order-otp">{order.otp}</p>
            <p className="text-sm text-[#5d4a38]">
              {order.type === 'delivery' ? 'Tell this code to the delivery person to receive your order.'
                : 'Tell this code at the counter to collect your order.'}
            </p>
          </div>
        )}
        {!failed && order.type === 'dine_in' && (
          <div className="rounded-2xl border border-[#e6cdb7] bg-[#fff1e5] p-4 text-center text-sm text-[#5d4a38]" data-testid="order-dine-in">
            We'll serve your order at <span className="font-bold text-[#855300]">Table {order.table?.label || '—'}</span>.
          </div>
        )}

        {/* Payment */}
        {needsPayment && r && (
          <div className="space-y-3 rounded-2xl border border-[#e6cdb7] bg-white p-5">
            <p className="font-bold">Pay {rupees(order.total)} by UPI</p>
            <a href={upiLink(r.upiId, r.payeeName, order.total, order.number)} className="block">
              <Button className="h-12 w-full rounded-full bg-[#855300] text-base text-white hover:bg-[#855300]/90">Pay with UPI app</Button>
            </a>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#fff1e5] px-3 py-2 text-sm">
              <span className="truncate">UPI ID: <b>{r.upiId}</b></span>
              <button
                type="button"
                className="flex items-center gap-1 text-[#855300]"
                onClick={() => { navigator.clipboard?.writeText(r.upiId).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}
              >
                <Copy className="h-4 w-4" />{copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="utr">After paying, enter the 12-digit UPI reference (UTR)</label>
              <div className="flex gap-2">
                <Input id="utr" inputMode="numeric" maxLength={14} value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="e.g. 412345678901" className="bg-white" />
                <Button onClick={submitUtr} disabled={busy === 'pay'} className="bg-[#855300] text-white hover:bg-[#855300]/90">
                  {busy === 'pay' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send'}
                </Button>
              </div>
              {utrError && <p className="text-sm text-[#b34b39]">{utrError}</p>}
              {order.payment.status === 'failed' && <p className="text-sm text-[#b34b39]">The restaurant has not received your payment yet. Please check and send the correct reference.</p>}
            </div>
          </div>
        )}
        {order.payment.method === 'online' && order.payment.status === 'claimed' && (
          <div className="rounded-2xl border border-[#e6cdb7] bg-white p-4 text-sm">
            Payment reference <b>{order.payment.upiRef}</b> sent. The restaurant will confirm it shortly.
          </div>
        )}

        {/* Items */}
        <div className="rounded-2xl border border-[#e6cdb7] bg-white p-5">
          <p className="mb-3 font-bold">Your items</p>
          <div className="space-y-3">
            {order.items.map((line, i) => (
              <div key={i} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{line.quantity} × {line.name}</p>
                  {lineDetail(line) && <p className="text-xs text-[#5d4a38]">{lineDetail(line)}</p>}
                  {line.note && <p className="text-xs text-[#5d4a38]">Note: {line.note}</p>}
                </div>
                <p className="whitespace-nowrap font-semibold">{rupees(line.lineTotal)}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 border-t border-[#e6cdb7] pt-3 text-sm">
            {order.deliveryFee > 0 && (
              <>
                <div className="flex justify-between"><span>Items</span><span>{rupees(order.subtotal)}</span></div>
                <div className="flex justify-between"><span>Delivery fee</span><span>{rupees(order.deliveryFee)}</span></div>
              </>
            )}
            <div className="flex justify-between text-base font-bold"><span>Total</span><span>{rupees(order.total)}</span></div>
            <p className="text-xs text-[#5d4a38]">{PAYMENT_LABEL(order.payment.method, order.payment.status, order.type)}</p>
          </div>
          {order.type === 'delivery' && (
            <p className="mt-3 rounded-xl bg-[#fff1e5] p-3 text-xs text-[#5d4a38]">
              Delivering to: {order.customer.address.line}{order.customer.address.landmark ? `, ${order.customer.address.landmark}` : ''} – {order.customer.address.pincode}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          {r?.phone && (
            <a href={`tel:${r.phone.split(/[,/]/)[0].replace(/[^\d+]/g, '')}`} className="flex-1">
              <Button variant="outline" className="w-full rounded-full border-[#e6cdb7] bg-white"><Phone className="mr-2 h-4 w-4" />Call restaurant</Button>
            </a>
          )}
          {order.status === 'placed' && (
            <Button variant="outline" onClick={cancel} disabled={busy === 'cancel'} className="flex-1 rounded-full border-[#b34b39]/40 bg-white text-[#9c2f2f]">
              {busy === 'cancel' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cancel order'}
            </Button>
          )}
        </div>
        {r?.slug && (
          <div className="flex items-center justify-center gap-5 text-sm font-medium text-[#855300]">
            <Link to={menuUrlForOrder(r.slug, token)} className="underline">Back to menu</Link>
            <Link to={withMyOrders(menuUrlForOrder(r.slug, token))} className="underline" data-testid="track-my-orders">All my orders</Link>
          </div>
        )}
        <p className="pt-2 text-center text-xs text-[#5d4a38]/70">Save this page to check your order later.</p>
      </div>
    </div>
  );
}
