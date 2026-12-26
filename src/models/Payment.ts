/**
 * Payment model — Slice 1
 * Card-only INR payments per D-008.
 */
export interface Payment {
  id: string;
  tabId: string;
  method: 'CARD';
  currency: 'INR';
  amountInr: number;
  paidAt: Date;
}

export interface PaymentStore {
  byId: Map<string, Payment>;
  byTab: Map<string, Payment[]>; // tabId -> payments
}

export function createPaymentStore(): PaymentStore {
  return {
    byId: new Map(),
    byTab: new Map(),
  };
}

export function addPayment(store: PaymentStore, payment: Payment): void {
  store.byId.set(payment.id, payment);
  const tabPayments = store.byTab.get(payment.tabId) || [];
  tabPayments.push(payment);
  store.byTab.set(payment.tabId, tabPayments);
}
