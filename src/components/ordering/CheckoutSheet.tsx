/**
 * Checkout: order type, customer details (checked here and again on the server), payment choice.
 * Dine-in is only offered when the menu was opened from a table QR.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Bike, Loader2, ShoppingBag, UtensilsCrossed, Wallet, Smartphone } from 'lucide-react';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { publicOrderApi, OrderApiError, type OrderingSettings, type OrderType, type PaymentMethod, type PublicOrder, type PlaceOrderData } from '@/lib/api';
import { rupees } from '@/lib/orderLabels';
import { cn } from '@/lib/utils';

export interface CheckoutLine {
  menuItem: string;
  quantity: number;
  options: Record<string, string>;
  addOns: string[];
  note: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  settings: OrderingSettings;
  tableCode: string;      // set when the menu was opened from a table QR
  tableLabel: string;
  lines: CheckoutLine[];
  subtotal: number;
  style?: CSSProperties;
  onPlaced: (order: PublicOrder) => void;
}

const SAVED_KEY = 'oneqr-customer';
const NAME_RX = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u;

const normalizePhone = (raw: string) => {
  let d = raw.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};

type Errors = Partial<Record<'type' | 'name' | 'phone' | 'address' | 'pincode' | 'payment' | 'form', string>>;

export default function CheckoutSheet({ open, onOpenChange, slug, settings, tableCode, tableLabel, lines, subtotal, style, onPlaced }: Props) {
  const types = useMemo<OrderType[]>(() => {
    if (tableCode) return settings.dineIn?.enabled !== false ? ['dine_in'] : [];
    const t: OrderType[] = [];
    if (settings.takeaway?.enabled !== false) t.push('takeaway');
    if (settings.delivery?.enabled) t.push('delivery');
    return t;
  }, [settings, tableCode]);

  const [type, setType] = useState<OrderType>(types[0] || 'takeaway');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [line, setLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<PaymentMethod | ''>('');
  const [website, setWebsite] = useState(''); // hidden from people; bots fill it in
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  // Fill in details from the last order on this phone.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}');
      setName(saved.name || '');
      setPhone(saved.phone || '');
      setLine(saved.address?.line || '');
      setLandmark(saved.address?.landmark || '');
      setPincode(saved.address?.pincode || '');
    } catch { /* storage not available */ }
  }, []);

  useEffect(() => {
    if (!types.includes(type) && types[0]) setType(types[0]);
  }, [types, type]);

  const fee = type === 'delivery' ? Number(settings.delivery?.fee) || 0 : 0;
  const total = subtotal + fee;
  const minOrder = type === 'delivery' ? Number(settings.delivery?.minOrder) || 0 : 0;
  const limit = Number(settings.onlineOnlyAbove) || 0;
  const onlineOk = !!settings.payment?.online && !!settings.payment?.upiId;
  const codEnabled = settings.payment?.cod !== false;
  const codBlocked = codEnabled && limit > 0 && total > limit;
  const codOk = codEnabled && !codBlocked;
  const codLabel = type === 'delivery' ? 'Cash on delivery' : 'Pay at counter';

  // Keep a valid payment choice selected.
  useEffect(() => {
    if (payment === 'cod' && !codOk) setPayment(onlineOk ? 'online' : '');
    else if (payment === 'online' && !onlineOk) setPayment(codOk ? 'cod' : '');
    else if (!payment) setPayment(codOk ? 'cod' : onlineOk ? 'online' : '');
  }, [codOk, onlineOk, payment]);

  const validate = (): Errors => {
    const e: Errors = {};
    const needsContact = type !== 'dine_in';
    const n = name.trim().replace(/\s+/g, ' ');
    if (needsContact && !n) e.name = 'Please enter your name.';
    else if (n && !NAME_RX.test(n)) e.name = 'Please enter a valid name (letters only).';
    if (needsContact && !phone.trim()) e.phone = 'Please enter your mobile number.';
    else if (phone.trim() && !normalizePhone(phone)) e.phone = 'Please enter a valid 10-digit mobile number.';
    if (type === 'delivery') {
      if (line.trim().length < 10) e.address = 'Please enter your full address (house/flat, building, street).';
      if (!/^[1-9]\d{5}$/.test(pincode.trim())) e.pincode = 'Please enter a valid 6-digit PIN code.';
    }
    if (!payment) e.payment = 'Please choose how you will pay.';
    if (minOrder > 0 && subtotal < minOrder) e.form = `Minimum order for delivery is ${rupees(minOrder)}.`;
    return e;
  };

  const placeOrder = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const data: PlaceOrderData = {
        type,
        tableCode: type === 'dine_in' ? tableCode : undefined,
        customer: {
          name: name.trim(),
          phone: phone.trim(),
          address: type === 'delivery' ? { line: line.trim(), landmark: landmark.trim(), pincode: pincode.trim() } : undefined,
        },
        items: lines.map((l) => ({ menuItem: l.menuItem, quantity: l.quantity, options: l.options, addOns: l.addOns, note: l.note || undefined })),
        note: note.trim() || undefined,
        paymentMethod: payment as PaymentMethod,
        website,
      };
      const { order } = await publicOrderApi.place(slug, data);
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim(), address: { line: line.trim(), landmark: landmark.trim(), pincode: pincode.trim() } }));
      } catch { /* storage not available */ }
      onPlaced(order);
    } catch (err) {
      if (err instanceof OrderApiError) {
        const field = (err.field || 'form') as keyof Errors;
        setErrors({ [['name', 'phone', 'address', 'pincode', 'payment', 'type'].includes(field) ? field : 'form']: err.message });
      } else {
        setErrors({ form: 'Could not place the order. Please try again.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const typeButton = (t: OrderType, Icon: typeof Bike, label: string, sub: string) => (
    <button
      key={t}
      type="button"
      onClick={() => setType(t)}
      className={cn(
        'flex flex-1 flex-col items-center gap-1 rounded-2xl border px-3 py-3 text-center transition-colors',
        type === t ? 'border-[var(--menu-primary)] bg-[var(--menu-soft)]' : 'border-[var(--menu-border)] bg-[var(--menu-surface)]'
      )}
    >
      <Icon className="h-5 w-5 text-[var(--menu-primary)]" />
      <span className="text-sm font-semibold text-[var(--menu-text)]">{label}</span>
      <span className="text-[11px] text-[var(--menu-muted)]">{sub}</span>
    </button>
  );

  const clearError = (k: keyof Errors) => setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  const field = 'border-[var(--menu-border)] bg-[var(--menu-surface)] text-[var(--menu-text)] placeholder:text-[var(--menu-muted)]';
  const err = (k: keyof Errors) => errors[k] && <p className="mt-1 text-xs font-medium text-[#b34b39]">{errors[k]}</p>;

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92vh] rounded-t-[28px] border-t border-[var(--menu-border)] bg-[var(--menu-surface)] text-[var(--menu-text)]" style={style}>
        <div className="space-y-5 overflow-y-auto px-4 pb-8 pt-3 sm:px-6">
          <DrawerTitle className="font-display text-2xl font-semibold">Checkout</DrawerTitle>

          {types.length === 0 ? (
            <p className="rounded-2xl bg-[#f8e3df] p-4 text-sm text-[#9c2f2f]">This restaurant is not taking these orders right now.</p>
          ) : (
            <>
              {/* Order type */}
              {type === 'dine_in' ? (
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--menu-primary)] bg-[var(--menu-soft)] p-4">
                  <UtensilsCrossed className="h-5 w-5 text-[var(--menu-primary)]" />
                  <div>
                    <p className="font-semibold">Dine-in · Table {tableLabel || '—'}</p>
                    <p className="text-xs text-[var(--menu-muted)]">Your food will be served at your table.</p>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="mb-2 text-sm font-semibold">How do you want your order?</p>
                  <div className="flex gap-2">
                    {types.includes('takeaway') && typeButton('takeaway', ShoppingBag, 'Takeaway', 'Collect at the counter')}
                    {types.includes('delivery') && typeButton('delivery', Bike, 'Delivery', fee > 0 ? `Delivery fee ${rupees(fee)}` : 'Free delivery')}
                  </div>
                  {type === 'delivery' && settings.delivery?.areaNote && (
                    <p className="mt-2 text-xs text-[var(--menu-muted)]">Delivery area: {settings.delivery.areaNote}</p>
                  )}
                </div>
              )}

              {/* Details */}
              <div className="space-y-3">
                <p className="text-sm font-semibold">{type === 'dine_in' ? 'Your details (optional)' : 'Your details'}</p>
                <div>
                  <Input value={name} onChange={(e) => { setName(e.target.value); clearError('name'); }} placeholder="Full name" autoComplete="name" maxLength={60} className={field} aria-invalid={!!errors.name} />
                  {err('name')}
                </div>
                <div>
                  <div className="flex">
                    <span className="flex items-center rounded-l-md border border-r-0 border-[var(--menu-border)] bg-[var(--menu-soft)] px-3 text-sm text-[var(--menu-muted)]">+91</span>
                    <Input value={phone} onChange={(e) => { setPhone(e.target.value); clearError('phone'); }} placeholder="10-digit mobile number" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} className={cn(field, 'rounded-l-none')} aria-invalid={!!errors.phone} />
                  </div>
                  {err('phone')}
                </div>
                {type === 'delivery' && (
                  <>
                    <div>
                      <Textarea value={line} onChange={(e) => { setLine(e.target.value); clearError('address'); }} placeholder="Flat / house no., building, street, area" rows={2} maxLength={200} className={field} aria-invalid={!!errors.address} />
                      {err('address')}
                    </div>
                    <div className="flex gap-2">
                      <Input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Landmark (optional)" maxLength={100} className={field} />
                      <div className="w-36 flex-shrink-0">
                        <Input value={pincode} onChange={(e) => { setPincode(e.target.value.replace(/\D/g, '').slice(0, 6)); clearError('pincode'); }} placeholder="PIN code" inputMode="numeric" autoComplete="postal-code" className={field} aria-invalid={!!errors.pincode} />
                      </div>
                    </div>
                    {err('pincode')}
                  </>
                )}
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the kitchen (optional)" rows={2} maxLength={300} className={field} />
                {/* Hidden from people: bots that fill every field get rejected. */}
                <input type="text" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" name="website" />
              </div>

              {/* Payment */}
              <div className="space-y-2">
                <p className="text-sm font-semibold">Payment</p>
                {codEnabled && (
                  <button type="button" disabled={!codOk} onClick={() => setPayment('cod')}
                    className={cn('flex w-full items-center gap-3 rounded-2xl border p-3 text-left', payment === 'cod' ? 'border-[var(--menu-primary)] bg-[var(--menu-soft)]' : 'border-[var(--menu-border)]', !codOk && 'cursor-not-allowed opacity-50')}>
                    <Wallet className="h-5 w-5 text-[var(--menu-primary)]" />
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">{codLabel}</span>
                      {codBlocked && <span className="block text-xs text-[#b34b39]">Orders above {rupees(limit)} must be paid online.</span>}
                    </span>
                  </button>
                )}
                {onlineOk && (
                  <button type="button" onClick={() => setPayment('online')}
                    className={cn('flex w-full items-center gap-3 rounded-2xl border p-3 text-left', payment === 'online' ? 'border-[var(--menu-primary)] bg-[var(--menu-soft)]' : 'border-[var(--menu-border)]')}>
                    <Smartphone className="h-5 w-5 text-[var(--menu-primary)]" />
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">Pay online (UPI)</span>
                      <span className="block text-xs text-[var(--menu-muted)]">GPay, PhonePe, Paytm or any UPI app</span>
                    </span>
                  </button>
                )}
                {!codOk && !onlineOk && <p className="text-sm text-[#b34b39]">Online payment is needed for this amount, but it is not set up. Please call the restaurant.</p>}
                {err('payment')}
              </div>

              {/* Total */}
              <div className="space-y-1 rounded-2xl border border-[var(--menu-border)] bg-[var(--menu-soft)] p-4 text-sm">
                <div className="flex justify-between"><span>Items</span><span>{rupees(subtotal)}</span></div>
                {fee > 0 && <div className="flex justify-between"><span>Delivery fee</span><span>{rupees(fee)}</span></div>}
                <div className="flex justify-between pt-1 text-base font-bold"><span>Total</span><span className="text-[var(--menu-primary)]">{rupees(total)}</span></div>
              </div>

              {errors.form && <p className="rounded-xl bg-[#f8e3df] p-3 text-sm font-medium text-[#9c2f2f]">{errors.form}</p>}

              <Button type="button" onClick={placeOrder} disabled={busy || (!codOk && !onlineOk)}
                className="h-12 w-full rounded-full bg-[var(--menu-primary)] text-base text-white hover:bg-[var(--menu-primary)]/90">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : `Place order · ${rupees(total)}`}
              </Button>
              <p className="text-center text-[11px] text-[var(--menu-muted)]">
                You will get a 4-digit order code on the next screen.
              </p>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
