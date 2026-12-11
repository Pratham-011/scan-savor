import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { orderApi } from '@/lib/api';
import { disableOrderAlerts, enableOrderAlerts, getAlertStatus, type AlertStatus } from '@/lib/orderAlerts';
import { isOrderSoundLocked, onOrderSoundChange, ringOnce, unlockOrderSound } from '@/lib/orderRing';

const STATUS_TEXT: Record<AlertStatus, string> = {
  on: 'This device gets a notification for every new order, even when this page is closed.',
  off: 'Turn on to get a notification on this device for every new order, even when this page is closed.',
  blocked: 'Notifications are blocked for this site. Allow them in your browser’s site settings (the lock icon next to the address), then reload.',
  'needs-home-screen': 'On iPhone or iPad: tap Share → Add to Home Screen, open OneQR from the home screen icon, log in, and turn alerts on there.',
  unsupported: 'This browser cannot show order notifications. Use Chrome on Android, or Chrome / Edge on a computer.',
};

export function OrderAlertsPanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [devices, setDevices] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [soundLocked, setSoundLocked] = useState(isOrderSoundLocked());

  const loadDevices = useCallback(() => {
    orderApi.pushDevices().then((r) => setDevices(r.devices.map((d) => d.device || 'Device'))).catch(() => {});
  }, []);

  useEffect(() => {
    getAlertStatus().then(setStatus).catch(() => setStatus('unsupported'));
    loadDevices();
    return onOrderSoundChange(() => setSoundLocked(isOrderSoundLocked()));
  }, [loadDevices]);

  const turnOn = async () => {
    setBusy(true);
    try {
      const next = await enableOrderAlerts();
      setStatus(next);
      loadDevices();
      if (next === 'on') toast({ title: 'Order alerts are on for this device' });
    } catch (err) {
      toast({ title: 'Could not turn on alerts', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await disableOrderAlerts();
      setStatus(await getAlertStatus());
      loadDevices();
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      const r = await orderApi.pushTest();
      toast({
        title: r.sent || r.failed ? `Test sent to ${r.sent} device${r.sent === 1 ? '' : 's'}` : 'No device has alerts turned on yet',
        description: r.failed ? `${r.failed} device${r.failed === 1 ? '' : 's'} could not be reached. Turn alerts off and on again on that device.` : undefined,
        variant: r.failed ? 'destructive' : undefined,
      });
      loadDevices();
    } catch (err) {
      toast({ title: 'Could not send a test', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const testSound = async () => {
    await unlockOrderSound();
    ringOnce();
  };

  return (
    <div className="glass space-y-3 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {status === 'on' ? <Bell className="mt-0.5 h-5 w-5 text-emerald-600" /> : <BellOff className="mt-0.5 h-5 w-5 text-muted-foreground" />}
          <div>
            <div className="font-semibold">New order alerts {status === 'on' ? '· on' : ''}</div>
            <p className="max-w-xl text-sm text-muted-foreground">{status ? STATUS_TEXT[status] : 'Checking this device…'}</p>
            {devices !== null && (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="alert-devices">
                {devices.length === 0 ? 'No device gets alerts yet.' : `Getting alerts: ${devices.join(', ')}.`} Turn them on for each phone or computer you use.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === 'off' && <Button data-testid="alerts-on" disabled={busy} onClick={turnOn}>Turn on alerts</Button>}
          {status === 'on' && (
            <>
              <Button variant="outline" disabled={busy} onClick={test}>Send test</Button>
              <Button variant="ghost" disabled={busy} onClick={turnOff}>Turn off</Button>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
        <span className="flex items-center gap-2 text-muted-foreground">
          {soundLocked ? <VolumeX className="h-4 w-4 text-amber-600" /> : <Volume2 className="h-4 w-4 text-emerald-600" />}
          {soundLocked
            ? 'Tap anywhere on this page once so it can ring for new orders.'
            : 'This page rings until every new order is accepted or rejected. Keep it open and the volume up.'}
        </span>
        <Button size="sm" variant="outline" onClick={testSound}>Test ring</Button>
      </div>
    </div>
  );
}
