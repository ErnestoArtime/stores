import { describe, expect, it } from 'vitest';
import { parseCheckoutReceipt } from './checkout-receipt';

describe('checkout receipt', () => {
  it('accepts the code and confirmed amount of a persisted order', () => {
    expect(parseCheckoutReceipt({ code: 'ORD-A1253FF9C000', total: 125.25 }))
      .toEqual({ code: 'ORD-A1253FF9C000', total: 125.25 });
  });

  it('accepts numeric Postgres strings and a total of zero', () => {
    expect(parseCheckoutReceipt({ code: 'ORD-F17C34A84209', total: '0.00' })?.total).toBe(0);
  });

  it.each([
    null, {}, { code: 'N/A', total: 10 }, { code: 'ORD-/otro', total: 10 },
    { code: 'ORD-123' }, { code: 'ORD-123', total: -1 },
    { code: 'ORD-123', total: Infinity }, { code: 'ORD-123', total: '' },
    { code: 'ORD-123', total: '1e3' }, { code: 'ORD-123', total: true }
  ])('does not confirm an unusable response (%j)', value => {
    expect(parseCheckoutReceipt(value)).toBeNull();
  });
});
