/**
 * The restaurant's three kinds of QR, side by side on the QR page:
 *   View-only menu        one QR, never takes orders
 *   Dine-in               one QR per table (made below on the QR page), dine-in orders for that table
 *   Takeaway & delivery   one QR for the counter, flyers, Instagram or WhatsApp
 * Dine-in and takeaway & delivery each have an on/off switch for ordering. When it is off, the QR
 * still opens the menu, without ordering.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Copy, Download, Eye, Loader2, UtensilsCrossed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { orderApi, type OrderingSettings } from '@/lib/api';

export const onlineQrUrl = (menuUrl: string) => (menuUrl ? `${menuUrl}?mode=online` : '');

const qrImage = (url: string) => `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(url)}`;

interface Props {
  menuUrl: string;
  tableCount: number;
  onDownload: (url: string, fileName: string) => void;
  onCopy: (url: string) => void;
  onMakeTableQrs: () => void;
}

type Channel = 'dineIn' | 'online';

export default function QrTypeCards({ menuUrl, tableCount, onDownload, onCopy, onMakeTableQrs }: Props) {
  const { toast } = useToast();
  const [settings, setSettings] = useState<OrderingSettings | null>(null);
  const [saving, setSaving] = useState<Channel | null>(null);

  useEffect(() => {
    orderApi.getSettings().then((res) => setSettings(res.ordering)).catch(() => setSettings(null));
  }, []);

  const enabled = !!settings?.enabled;
  const dineInOn = enabled && settings?.dineIn?.enabled !== false;
  const onlineTypes = [settings?.takeaway?.enabled !== false ? 'takeaway' : '', settings?.delivery?.enabled ? 'delivery' : ''].filter(Boolean);
  const onlineOn = enabled && settings?.takeawayDelivery?.enabled !== false && onlineTypes.length > 0;

  const toggle = async (channel: Channel, on: boolean) => {
    if (!settings) return;
    const change: Partial<OrderingSettings> = channel === 'dineIn'
      ? { dineIn: { enabled: on } }
      : { takeawayDelivery: { enabled: on }, ...(on && onlineTypes.length === 0 ? { takeaway: { enabled: true } } : {}) };
    if (on && !enabled) {
      // Ordering was off for the whole restaurant: switch it on for this QR only.
      Object.assign(change, { enabled: true }, channel === 'dineIn' ? { takeawayDelivery: { enabled: false } } : { dineIn: { enabled: false } });
    }
    setSaving(channel);
    try {
      const res = await orderApi.saveSettings(change);
      setSettings(res.ordering);
      toast({
        title: `${channel === 'dineIn' ? 'Dine-in' : 'Takeaway & delivery'} ordering ${on ? 'on' : 'off'}`,
        description: on ? 'Customers can order with this QR now.' : 'This QR now shows the menu only.',
      });
    } catch (err) {
      toast({ title: 'Could not change ordering', description: err instanceof Error ? err.message : 'Please try again', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const onlineUrl = onlineQrUrl(menuUrl);

  const orderingSwitch = (channel: Channel, on: boolean) => (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/50 px-3 py-2.5">
      <span className="text-sm">
        <span className="block font-semibold">{on ? 'Ordering on' : 'Ordering off'}</span>
        <span className="block text-xs text-muted-foreground">{on ? 'Customers can order' : 'Shows the menu only'}</span>
      </span>
      {saving === channel ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <Switch checked={on} onCheckedChange={(v) => toggle(channel, v)} disabled={!settings} data-testid={`qr-switch-${channel}`} />
      )}
    </label>
  );

  return (
    <div className="glass rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4" data-testid="qr-type-cards">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-semibold">Your 3 QR codes</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Print each one where it fits. Turn ordering off any time; the QR then just shows your menu.
        </p>
        {settings && settings.acceptingOrders === false && enabled && (
          <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
            All orders are paused on the <Link to="/dashboard/orders" className="font-semibold underline">Orders page</Link>. Turn &quot;Accepting orders&quot; back on there.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* View-only */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/60 p-4" data-testid="qr-card-view">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">View-only menu</h3>
          </div>
          <p className="text-xs text-muted-foreground">For the entrance, reception or walls. Customers see the menu; no ordering.</p>
          {menuUrl && <img src={qrImage(menuUrl)} alt="View-only menu QR" className="mx-auto h-36 w-36 rounded-lg bg-white p-2" />}
          <div className="mt-auto grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => onDownload(menuUrl, 'menu-view-only-qr.png')}><Download className="mr-1.5 h-4 w-4" />Download</Button>
            <Button variant="outline" size="sm" onClick={() => onCopy(menuUrl)}><Copy className="mr-1.5 h-4 w-4" />Copy link</Button>
          </div>
        </div>

        {/* Dine-in */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/60 p-4" data-testid="qr-card-dine-in">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Dine-in ordering</h3>
          </div>
          <p className="text-xs text-muted-foreground">One QR per table. Customers order and you see the table number on the order.</p>
          {orderingSwitch('dineIn', dineInOn)}
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border/70 p-4 text-center">
            <p className="text-3xl font-bold">{tableCount}</p>
            <p className="text-xs text-muted-foreground">table QR{tableCount === 1 ? '' : 's'} made</p>
          </div>
          <Button variant="outline" size="sm" onClick={onMakeTableQrs}>{tableCount ? 'Make or download table QRs' : 'Make table QRs'}</Button>
        </div>

        {/* Takeaway & delivery */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/60 p-4" data-testid="qr-card-online">
          <div className="flex items-center gap-2">
            <Bike className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Takeaway &amp; delivery</h3>
          </div>
          <p className="text-xs text-muted-foreground">
            For the counter, flyers, Instagram or WhatsApp. Offers{' '}
            {onlineTypes.length ? onlineTypes.join(' and ') : 'nothing yet'} (change in <Link to="/dashboard/orders" className="underline">Orders → Settings</Link>).
          </p>
          {orderingSwitch('online', onlineOn)}
          {onlineUrl && <img src={qrImage(onlineUrl)} alt="Takeaway and delivery QR" className="mx-auto h-36 w-36 rounded-lg bg-white p-2" />}
          <div className="mt-auto grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => onDownload(onlineUrl, 'takeaway-delivery-qr.png')}><Download className="mr-1.5 h-4 w-4" />Download</Button>
            <Button variant="outline" size="sm" onClick={() => onCopy(onlineUrl)}><Copy className="mr-1.5 h-4 w-4" />Copy link</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
