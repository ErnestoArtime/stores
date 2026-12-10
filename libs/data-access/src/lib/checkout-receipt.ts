export interface CheckoutReceipt {
  code: string;
  total: number;
}

/** The UI must not clear a cart or offer tracking without a usable server receipt. */
export function parseCheckoutReceipt(value: unknown): CheckoutReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const { code, total } = value as { code?: unknown; total?: unknown };
  if (typeof code !== 'string' || !/^ORD-[a-z0-9-]{3,60}$/i.test(code)) return null;
  const amount = typeof total === 'string' && /^\d+(?:\.\d{1,2})?$/.test(total)
    ? Number(total)
    : total;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return null;
  return { code, total: amount };
}
