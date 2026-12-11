import type { OrderStatus, OrderType, PaymentMethod, PaymentStatus, OrderLine } from '@/lib/api';

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  dine_in: 'Dine-in',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

/** What the customer reads on the tracking page. */
export const CUSTOMER_STATUS_TEXT: Record<OrderStatus, string> = {
  placed: 'Waiting for the restaurant to accept your order',
  accepted: 'Your order is accepted',
  preparing: 'Your food is being prepared',
  ready: 'Your order is ready',
  out_for_delivery: 'Your order is on the way',
  completed: 'Order completed. Enjoy your meal!',
  rejected: 'The restaurant could not take this order',
  cancelled: 'This order was cancelled',
};

export const PAYMENT_LABEL = (method: PaymentMethod, status: PaymentStatus, type?: OrderType) => {
  if (method === 'cod') {
    const how = type === 'delivery' ? 'Cash on delivery' : 'Pay at counter';
    return status === 'paid' ? `${how} · Paid` : how;
  }
  return {
    pending: 'Online (UPI) · Not paid yet',
    claimed: 'Online (UPI) · Customer says paid',
    paid: 'Online (UPI) · Paid',
    failed: 'Online (UPI) · Payment not received',
    due: 'Online (UPI)',
  }[status];
};

export const isFinal = (s: OrderStatus) => s === 'completed' || s === 'rejected' || s === 'cancelled';

export const rupees = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const lineDetail = (line: OrderLine) =>
  [...line.variants.map((v) => v.option), ...line.addOns.map((a) => `+ ${a.name}`)].join(' · ');

/** UPI deep link: opens GPay / PhonePe / Paytm etc. with the amount filled in. */
export const upiLink = (upiId: string, payee: string, amount: number, orderNumber: number) => {
  const p = new URLSearchParams({ pa: upiId, pn: payee, am: amount.toFixed(2), cu: 'INR', tn: `Order ${orderNumber}` });
  return `upi://pay?${p.toString()}`;
};
