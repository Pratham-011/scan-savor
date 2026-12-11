import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { OrderingSettings } from '@/lib/api';

export const DEFAULT_ORDERING: OrderingSettings = {
  enabled: false,
  acceptingOrders: true,
  dineIn: { enabled: true },
  takeaway: { enabled: true },
  delivery: { enabled: false, fee: 0, minOrder: 0, areaNote: '' },
  payment: { cod: true, online: false, upiId: '', payeeName: '' },
  onlineOnlyAbove: 0,
};

/** Fills in any fields an older restaurant record does not have yet. */
export const withDefaults = (s?: Partial<OrderingSettings> | null): OrderingSettings => ({
  ...DEFAULT_ORDERING,
  ...(s || {}),
  dineIn: { ...DEFAULT_ORDERING.dineIn, ...(s?.dineIn || {}) },
  takeaway: { ...DEFAULT_ORDERING.takeaway, ...(s?.takeaway || {}) },
  delivery: { ...DEFAULT_ORDERING.delivery, ...(s?.delivery || {}) },
  payment: { ...DEFAULT_ORDERING.payment, ...(s?.payment || {}) },
});

const UPI_RX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: OrderingSettings;
  onSave: (settings: OrderingSettings) => Promise<void>;
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div>
        <div className="text-sm font-medium">{title}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

const money = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
};

export function OrderSettingsDialog({ open, onOpenChange, settings, onSave }: Props) {
  const [form, setForm] = useState<OrderingSettings>(settings);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(withDefaults(settings));
      setError('');
    }
  }, [open, settings]);

  const set = (patch: Partial<OrderingSettings>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    const upi = form.payment.upiId.replace(/\s/g, '');
    if (form.payment.online && !UPI_RX.test(upi)) return setError('Enter a valid UPI ID, for example shopname@okaxis.');
    if (!form.payment.online && !form.payment.cod) return setError('Turn on at least one way to pay.');
    if (form.enabled && !form.dineIn.enabled && !form.takeaway.enabled && !form.delivery.enabled) return setError('Turn on at least one of dine-in, takeaway or delivery.');
    setError('');
    setSaving(true);
    try {
      // The limit only matters when both ways to pay are on.
      const onlineOnlyAbove = form.payment.online && form.payment.cod ? form.onlineOnlyAbove : 0;
      await onSave({ ...form, onlineOnlyAbove, payment: { ...form.payment, upiId: upi } });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Order settings</DialogTitle>
          <DialogDescription>Customers order from your QR menu. Turn on what you offer.</DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-border">
          <div className="pb-2">
            <Row title="Take orders from the QR menu" hint="When off, the menu works as before: view only.">
              <Switch data-testid="setting-enabled" checked={form.enabled} onCheckedChange={(v) => set({ enabled: v })} />
            </Row>
            <Row title="Accepting orders right now" hint="Turn off to pause orders when the kitchen is busy or closed.">
              <Switch checked={form.acceptingOrders} onCheckedChange={(v) => set({ acceptingOrders: v })} />
            </Row>
          </div>

          <div className="py-2">
            <div className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Order types</div>
            <Row title="Dine-in" hint="Ordered from the table QRs; the table comes from the QR. No order code needed. Turn table QR ordering on or off on the QR page.">
              <Switch checked={form.dineIn.enabled} onCheckedChange={(v) => set({ dineIn: { enabled: v } })} />
            </Row>
            <Row title="Takeaway" hint="Ordered from the takeaway & delivery QR. The customer collects at the counter.">
              <Switch checked={form.takeaway.enabled} onCheckedChange={(v) => set({ takeaway: { enabled: v } })} />
            </Row>
            <Row title="Delivery">
              <Switch checked={form.delivery.enabled} onCheckedChange={(v) => set({ delivery: { ...form.delivery, enabled: v } })} />
            </Row>
            {form.delivery.enabled && (
              <div className="grid gap-3 pb-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="delivery-fee">Delivery fee (₹)</Label>
                  <Input id="delivery-fee" type="number" min={0} inputMode="decimal" value={form.delivery.fee || ''} placeholder="0"
                    onChange={(e) => set({ delivery: { ...form.delivery, fee: money(e.target.value) } })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="delivery-min">Minimum order (₹)</Label>
                  <Input id="delivery-min" type="number" min={0} inputMode="decimal" value={form.delivery.minOrder || ''} placeholder="0"
                    onChange={(e) => set({ delivery: { ...form.delivery, minOrder: money(e.target.value) } })} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="delivery-area">Delivery area (shown to customers)</Label>
                  <Input id="delivery-area" maxLength={120} value={form.delivery.areaNote} placeholder="e.g. Within 3 km of Bhayandar West"
                    onChange={(e) => set({ delivery: { ...form.delivery, areaNote: e.target.value } })} />
                </div>
              </div>
            )}
          </div>

          <div className="py-2">
            <div className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payment</div>
            <Row title="Cash / pay at counter" hint="Cash on delivery for delivery orders.">
              <Switch checked={form.payment.cod} onCheckedChange={(v) => set({ payment: { ...form.payment, cod: v } })} />
            </Row>
            <Row title="Online (UPI)" hint="Money goes straight to your UPI ID. You confirm it in your UPI app.">
              <Switch checked={form.payment.online} onCheckedChange={(v) => set({ payment: { ...form.payment, online: v } })} />
            </Row>
            {form.payment.online && (
              <div className="grid gap-3 pb-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="upi-id">Your UPI ID</Label>
                  <Input id="upi-id" value={form.payment.upiId} placeholder="shopname@okaxis" autoCapitalize="none"
                    onChange={(e) => set({ payment: { ...form.payment, upiId: e.target.value } })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="upi-name">Name on UPI</Label>
                  <Input id="upi-name" maxLength={60} value={form.payment.payeeName} placeholder="Your shop name"
                    onChange={(e) => set({ payment: { ...form.payment, payeeName: e.target.value } })} />
                </div>
              </div>
            )}
            {form.payment.online && form.payment.cod && (
              <div className="space-y-1 pb-2">
                <Label htmlFor="online-above">Online payment required above (₹)</Label>
                <Input id="online-above" type="number" min={0} inputMode="decimal" value={form.onlineOnlyAbove || ''} placeholder="0 = no limit"
                  onChange={(e) => set({ onlineOnlyAbove: money(e.target.value) })} />
                <p className="text-xs text-muted-foreground">
                  {form.onlineOnlyAbove > 0
                    ? `Orders above ₹${form.onlineOnlyAbove.toLocaleString('en-IN')} can only be paid online. Smaller orders can pay cash.`
                    : 'Leave empty to let customers pay cash for any amount.'}
                </p>
              </div>
            )}
          </div>
        </div>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button data-testid="settings-save" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
