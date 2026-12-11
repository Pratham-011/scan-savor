/**
 * Asked when a customer opens the menu (if the restaurant takes orders):
 * dine-in, takeaway or delivery. The checkout then asks only for the details that type needs.
 */
import type { CSSProperties } from 'react';
import { Bike, ChevronRight, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import type { OrderingSettings, OrderType } from '@/lib/api';
import { rupees } from '@/lib/orderLabels';

/**
 * The restaurant prints three kinds of QR:
 *   view   /menu/<slug>                            menu only, no ordering
 *   table  /menu/<slug>?mode=ordering&table=<code> one per table, dine-in orders
 *   online /menu/<slug>?mode=online                takeaway and delivery orders
 */
export type QrChannel = 'view' | 'table' | 'online';

export const qrChannelFromUrl = (params: URLSearchParams): { channel: QrChannel; tableCode: string } => {
  const tableCode = params.get('table')?.trim() || params.get('locationIdentifier')?.trim() || '';
  if (tableCode) return { channel: 'table', tableCode };
  if (params.get('mode') === 'online') return { channel: 'online', tableCode: '' };
  return { channel: 'view', tableCode: '' };
};

/** Order types the customer can choose with the QR they scanned. Each QR type has its own on/off switch. */
export const availableOrderTypes = (settings: OrderingSettings | undefined, channel: QrChannel): OrderType[] => {
  if (!settings?.enabled) return [];
  if (channel === 'table') return settings.dineIn?.enabled !== false ? ['dine_in'] : [];
  if (channel !== 'online' || settings.takeawayDelivery?.enabled === false) return [];
  const t: OrderType[] = [];
  if (settings.takeaway?.enabled !== false) t.push('takeaway');
  if (settings.delivery?.enabled) t.push('delivery');
  return t;
};

export const ORDER_TYPE_CHOICE: Record<OrderType, { label: string; icon: typeof Bike }> = {
  dine_in: { label: 'Dine-in', icon: UtensilsCrossed },
  takeaway: { label: 'Takeaway', icon: ShoppingBag },
  delivery: { label: 'Delivery', icon: Bike },
};

export const orderTypeHint = (t: OrderType, settings: OrderingSettings, tableLabel = '') => {
  if (t === 'dine_in') return tableLabel ? `Eat here. We serve it at Table ${tableLabel}.` : 'Eat here. We serve it at your table.';
  if (t === 'takeaway') return 'Pick it up at the counter.';
  const fee = Number(settings.delivery?.fee) || 0;
  const min = Number(settings.delivery?.minOrder) || 0;
  return [fee > 0 ? `Delivery fee ${rupees(fee)}` : 'Free delivery', min > 0 ? `min. order ${rupees(min)}` : '', settings.delivery?.areaNote || '']
    .filter(Boolean).join(' · ');
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restaurantName?: string;
  settings: OrderingSettings;
  types: OrderType[];
  value: OrderType | null;
  onChoose: (type: OrderType) => void;
  tableLabel?: string;
  style?: CSSProperties;
}

export default function OrderTypePicker({ open, onOpenChange, restaurantName, settings, types, value, onChoose, tableLabel, style }: Props) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="rounded-t-[28px] border-t border-[var(--menu-border)] bg-[var(--menu-surface)] text-[var(--menu-text)]" style={style} data-testid="order-type-picker">
        <div className="space-y-4 px-4 pb-8 pt-3 sm:px-6">
          <div className="text-center">
            <DrawerTitle className="font-display text-2xl font-semibold">How would you like to order?</DrawerTitle>
            <DrawerDescription className="mt-1 text-sm text-[var(--menu-muted)]">
              {restaurantName ? `${restaurantName} takes orders right here.` : 'Order right here from the menu.'} You can change this later.
            </DrawerDescription>
          </div>

          <div className="space-y-2">
            {types.map((t) => {
              const { label, icon: Icon } = ORDER_TYPE_CHOICE[t];
              return (
                <button
                  key={t}
                  type="button"
                  data-testid={`order-type-${t}`}
                  onClick={() => onChoose(t)}
                  className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-colors ${value === t ? 'border-[var(--menu-primary)] bg-[var(--menu-soft)]' : 'border-[var(--menu-border)] bg-[var(--menu-surface)] hover:bg-[var(--menu-soft)]'}`}
                >
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[var(--menu-soft)]">
                    <Icon className="h-5 w-5 text-[var(--menu-primary)]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold">{label}</span>
                    <span className="block text-xs text-[var(--menu-muted)]">{orderTypeHint(t, settings, tableLabel)}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 flex-shrink-0 text-[var(--menu-muted)]" />
                </button>
              );
            })}
          </div>

          <button type="button" onClick={() => onOpenChange(false)} className="block w-full text-center text-sm font-medium text-[var(--menu-muted)] underline underline-offset-4">
            Just looking at the menu
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
