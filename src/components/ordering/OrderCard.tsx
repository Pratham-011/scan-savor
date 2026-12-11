import { useEffect, useState } from 'react';
import { Bike, Check, ChefHat, Clock, MapPin, Phone, ShoppingBag, UtensilsCrossed, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { OrderStatus, ShopOrder } from '@/lib/api';
import { ORDER_TYPE_LABEL, PAYMENT_LABEL, STATUS_LABEL, isFinal, lineDetail, rupees } from '@/lib/orderLabels';

export const STATUS_CLASS: Record<OrderStatus, string> = {
  placed: 'bg-amber-500/15 text-amber-700 border-amber-500/40 dark:text-amber-300',
  accepted: 'bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-300',
  preparing: 'bg-orange-500/15 text-orange-700 border-orange-500/30 dark:text-orange-300',
  ready: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  out_for_delivery: 'bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-300',
  completed: 'bg-muted text-muted-foreground border-border',
  rejected: 'bg-destructive/15 text-destructive border-destructive/30',
  cancelled: 'bg-destructive/15 text-destructive border-destructive/30',
};

const TYPE_ICON = { dine_in: UtensilsCrossed, takeaway: ShoppingBag, delivery: Bike };

const PREP_CHOICES = [10, 15, 20, 30, 45];
const REJECT_REASONS = ['Kitchen is closed', 'Item not available', 'Too busy right now', 'Outside our delivery area'];

export type StatusUpdate = { status: OrderStatus; prepMinutes?: number; reason?: string; otp?: string };

interface Props {
  order: ShopOrder;
  now: number;
  onStatus: (order: ShopOrder, update: StatusUpdate) => Promise<void>;
  onPayment: (order: ShopOrder, status: 'paid' | 'failed') => Promise<void>;
}

const minutesAgo = (iso: string, now: number) => {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h ${mins % 60} min ago`;
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
};

type DialogMode = null | 'accept' | 'reject' | 'cancel' | 'complete';

export function OrderCard({ order, now, onStatus, onPayment }: Props) {
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<DialogMode>(null);
  const TypeIcon = TYPE_ICON[order.type];
  const isNew = order.status === 'placed';
  const final = isFinal(order.status);
  const needsCode = order.type !== 'dine_in' && !order.otpVerifiedAt;
  const address = order.customer?.address;
  // The customer's location pin, when they shared it, is more exact than the typed address.
  const pin = address?.location && Number.isFinite(address.location.lat) && Number.isFinite(address.location.lng) ? address.location : null;
  const mapsQuery = pin ? `${pin.lat},${pin.lng}` : address?.line ? encodeURIComponent([address.line, address.landmark, address.pincode].filter(Boolean).join(', ')) : '';

  const run = async (update: StatusUpdate) => {
    setBusy(true);
    try {
      await onStatus(order, update);
      setDialog(null);
    } catch {
      /* the page shows the error; keep the dialog open so it can be corrected */
    } finally {
      setBusy(false);
    }
  };

  const pay = async (status: 'paid' | 'failed') => {
    setBusy(true);
    try {
      await onPayment(order, status);
    } finally {
      setBusy(false);
    }
  };

  // The main next step for this order.
  const next: { label: string; icon: typeof Check; action: () => void } | null = (() => {
    switch (order.status) {
      case 'accepted':
        return { label: 'Start preparing', icon: ChefHat, action: () => run({ status: 'preparing' }) };
      case 'preparing':
        return { label: 'Mark ready', icon: Check, action: () => run({ status: 'ready' }) };
      case 'ready':
        return order.type === 'delivery'
          ? { label: 'Out for delivery', icon: Bike, action: () => run({ status: 'out_for_delivery' }) }
          : { label: order.type === 'dine_in' ? 'Served · complete' : 'Handed over · complete', icon: Check, action: () => setDialog('complete') };
      case 'out_for_delivery':
        return { label: 'Delivered · complete', icon: Check, action: () => setDialog('complete') };
      default:
        return null;
    }
  })();

  return (
    <div
      data-testid="shop-order"
      data-order-number={order.number}
      className={cn(
        'glass flex flex-col gap-4 rounded-2xl p-4 sm:p-5',
        isNew && 'ring-2 ring-amber-500 shadow-lg shadow-amber-500/20',
        final && 'opacity-80',
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-2xl font-bold">#{order.number}</span>
            <Badge variant="outline" className={cn('border', STATUS_CLASS[order.status])}>
              {STATUS_LABEL[order.status]}
            </Badge>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <TypeIcon className="h-4 w-4" />
              {ORDER_TYPE_LABEL[order.type]}
              {order.table?.label ? ` · Table ${order.table.label}` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {minutesAgo(order.createdAt, now)}
            </span>
            {order.prepMinutes && !final ? <span>Ready in ~{order.prepMinutes} min</span> : null}
          </div>
        </div>
        {order.type === 'dine_in' ? (
          <div className="shrink-0 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Table</div>
            <div data-testid="shop-order-table" className="text-xl font-bold">{order.table?.label || '—'}</div>
          </div>
        ) : (
          <div className="shrink-0 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-center" title="The customer sees this code too">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Code</div>
            <div data-testid="shop-order-otp" className="font-mono text-xl font-bold tracking-[0.2em]">{order.otp}</div>
          </div>
        )}
      </div>

      {/* Customer */}
      {(order.customer?.name || order.customer?.phone) && (
        <div className="space-y-1 rounded-xl bg-muted/40 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{order.customer.name || 'Customer'}</span>
            {order.customer.phone && (
              <a href={`tel:+91${order.customer.phone}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                <Phone className="h-3.5 w-3.5" />
                {order.customer.phone.replace(/(\d{5})(\d{5})/, '$1 $2')}
              </a>
            )}
          </div>
          {order.type === 'delivery' && address?.line && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-start gap-1 text-muted-foreground hover:text-foreground"
            >
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {address.line}
                {address.landmark ? `, near ${address.landmark}` : ''}
                {address.pincode ? ` - ${address.pincode}` : ''}
                {pin && <span className="ml-1 font-medium text-primary" data-testid="shop-order-pin">· Open location pin</span>}
              </span>
            </a>
          )}
        </div>
      )}

      {/* Items */}
      <ul className="space-y-2 text-sm">
        {order.items.map((line, i) => {
          const detail = lineDetail(line);
          return (
            <li key={i} className="flex justify-between gap-3">
              <div className="min-w-0">
                <span className="font-semibold">{line.quantity} × </span>
                <span className="font-medium">{line.name}</span>
                {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
                {line.note && <div className="text-xs italic text-amber-700 dark:text-amber-300">“{line.note}”</div>}
              </div>
              <span className="shrink-0 tabular-nums">{rupees(line.lineTotal)}</span>
            </li>
          );
        })}
      </ul>
      {order.note && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="font-semibold">Note: </span>
          {order.note}
        </div>
      )}

      {/* Totals and payment */}
      <div className="space-y-1 border-t border-border pt-3 text-sm">
        {order.deliveryFee > 0 && (
          <>
            <div className="flex justify-between text-muted-foreground"><span>Items</span><span>{rupees(order.subtotal)}</span></div>
            <div className="flex justify-between text-muted-foreground"><span>Delivery</span><span>{rupees(order.deliveryFee)}</span></div>
          </>
        )}
        <div className="flex justify-between text-base font-bold"><span>Total</span><span>{rupees(order.total)}</span></div>
        <div
          className={cn(
            'text-sm font-medium',
            order.payment.status === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : order.payment.status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {PAYMENT_LABEL(order.payment.method, order.payment.status, order.type)}
        </div>
        {order.payment.method === 'online' && order.payment.upiRef && (
          <div className="text-xs text-muted-foreground">
            UPI reference (UTR): <span className="font-mono text-foreground">{order.payment.upiRef}</span> · check it in your UPI app
          </div>
        )}
        {order.payment.method === 'online' && order.payment.status !== 'paid' && !['rejected', 'cancelled'].includes(order.status) && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => pay('paid')}>Payment received</Button>
            {order.payment.status === 'claimed' && (
              <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => pay('failed')}>Not received</Button>
            )}
          </div>
        )}
      </div>

      {order.reason && ['rejected', 'cancelled'].includes(order.status) && (
        <div className="text-sm text-destructive">Reason: {order.reason}</div>
      )}

      {/* Actions */}
      {!final && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {isNew ? (
            <>
              <Button className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={() => setDialog('accept')}>
                <Check className="mr-2 h-4 w-4" /> Accept
              </Button>
              <Button variant="outline" className="flex-1 text-destructive" disabled={busy} onClick={() => setDialog('reject')}>
                <X className="mr-2 h-4 w-4" /> Reject
              </Button>
            </>
          ) : (
            <>
              {next && (
                <Button className="flex-1" disabled={busy} onClick={next.action}>
                  <next.icon className="mr-2 h-4 w-4" /> {next.label}
                </Button>
              )}
              {['accepted', 'preparing'].includes(order.status) && (
                <Button variant="outline" disabled={busy} onClick={() => setDialog('complete')}>Complete</Button>
              )}
              <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => setDialog('cancel')}>Cancel order</Button>
            </>
          )}
        </div>
      )}

      <AcceptDialog open={dialog === 'accept'} busy={busy} onClose={() => setDialog(null)} onConfirm={(m) => run({ status: 'accepted', prepMinutes: m })} />
      <ReasonDialog
        open={dialog === 'reject' || dialog === 'cancel'}
        mode={dialog === 'cancel' ? 'cancel' : 'reject'}
        busy={busy}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run({ status: dialog === 'cancel' ? 'cancelled' : 'rejected', reason })}
      />
      <CompleteDialog
        open={dialog === 'complete'}
        order={order}
        needsCode={needsCode}
        busy={busy}
        onClose={() => setDialog(null)}
        onConfirm={(otp) => run({ status: 'completed', otp })}
      />
    </div>
  );
}

function AcceptDialog({ open, busy, onClose, onConfirm }: { open: boolean; busy: boolean; onClose: () => void; onConfirm: (minutes: number) => void }) {
  const [minutes, setMinutes] = useState(15);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Accept order</DialogTitle>
          <DialogDescription>How long until it is ready? The customer sees this.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {PREP_CHOICES.map((m) => (
            <Button key={m} type="button" variant={minutes === m ? 'default' : 'outline'} onClick={() => setMinutes(m)}>
              {m} min
            </Button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Back</Button>
          <Button className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={() => onConfirm(minutes)}>
            Accept · ready in {minutes} min
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({ open, mode, busy, onClose, onConfirm }: { open: boolean; mode: 'reject' | 'cancel'; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === 'reject' ? 'Reject order' : 'Cancel order'}</DialogTitle>
          <DialogDescription>The customer sees this reason.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {REJECT_REASONS.map((r) => (
            <Button key={r} type="button" size="sm" variant={reason === r ? 'default' : 'outline'} onClick={() => setReason(r)}>
              {r}
            </Button>
          ))}
        </div>
        <Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Or write a reason" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Back</Button>
          <Button variant="destructive" disabled={busy} onClick={() => onConfirm(reason.trim())}>
            {mode === 'reject' ? 'Reject order' : 'Cancel order'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompleteDialog({ open, order, needsCode, busy, onClose, onConfirm }: { open: boolean; order: ShopOrder; needsCode: boolean; busy: boolean; onClose: () => void; onConfirm: (otp?: string) => void }) {
  const [code, setCode] = useState('');
  useEffect(() => {
    if (open) setCode('');
  }, [open]);
  const unpaidOnline = order.payment.method === 'online' && order.payment.status !== 'paid';
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Complete order #{order.number}</DialogTitle>
          <DialogDescription>
            {needsCode
              ? 'Ask the customer for the 4-digit code on their phone and type it here before handing over the order.'
              : 'Mark this order as served.'}
          </DialogDescription>
        </DialogHeader>
        {needsCode && (
          <div className="space-y-2">
            <Label htmlFor={`otp-${order._id}`}>Customer's order code</Label>
            <Input
              id={`otp-${order._id}`}
              data-testid="complete-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="text-center font-mono text-2xl tracking-[0.5em]"
              placeholder="••••"
              autoFocus
            />
          </div>
        )}
        {order.payment.method === 'cod' && order.payment.status !== 'paid' && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm">Collect {rupees(order.total)} in cash or UPI before handing over.</p>
        )}
        {unpaidOnline && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">This online payment is not marked received yet. Check your UPI app first.</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Back</Button>
          <Button disabled={busy || (needsCode && code.length !== 4)} onClick={() => onConfirm(needsCode ? code : undefined)}>
            Complete order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
