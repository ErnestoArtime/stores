import { TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { User } from '@supabase/supabase-js';
import { CartService, PersistedCartItem } from './cart.service';
import { Product } from '@stores/domain';
import { SupabaseClientService } from './supabase.client';
import { AuthService } from './auth.service';

const CART_STORAGE_KEY = 'stores_cart_v1';

const mockProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'p1',
  tenantId: 't1',
  storeId: 's1',
  categoryId: 'c1',
  name: 'Test Product',
  sku: 'TP001',
  description: 'A test product',
  price: 10,
  stock: 5,
  unit: 'unidad',
  imageUrl: '',
  status: 'active',
  tags: [],
  ...overrides
});

const otherTenantProduct = mockProduct({
  id: 'p2',
  tenantId: 't2',
  name: 'Other Tenant Product'
});

interface MockSupabase {
  configured: boolean;
  client: {
    from: (table: string) => unknown;
  };
  singleResponse: { data: { items: PersistedCartItem[] } | null; error: Error | null };
  upsertCalls: unknown[][];
  singleCalls: string[][];
  setSingleResponse: (data: { items: PersistedCartItem[] } | null, error?: Error | null) => void;
}

function createMockSupabase(): MockSupabase {
  const state: MockSupabase = {
    configured: true,
    client: {} as MockSupabase['client'],
    singleResponse: { data: null, error: null },
    upsertCalls: [],
    singleCalls: [],
    setSingleResponse(data, error = null) {
      this.singleResponse = { data, error };
    }
  };

  const chain = {
    select: () => chain,
    eq: (...args: string[]) => {
      state.singleCalls[state.singleCalls.length - 1]?.push(...args);
      return chain;
    },
    single: () => {
      state.singleCalls.push([]);
      return Promise.resolve(state.singleResponse);
    },
    upsert: (...args: unknown[]) => {
      state.upsertCalls.push(args);
      return Promise.resolve({ data: null, error: null });
    }
  };

  state.client = {
    from: () => chain
  };

  return state;
}

describe('CartService', () => {
  let service: CartService;
  let mockSupabase: MockSupabase;
  let mockUserSignal: WritableSignal<User | null>;

  beforeEach(() => {
    localStorage.clear();
    mockSupabase = createMockSupabase();
    mockUserSignal = signal<User | null>(null);

    const mockAuthService = {
      user: mockUserSignal.asReadonly()
    } as unknown as AuthService;

    TestBed.configureTestingModule({
      providers: [
        CartService,
        { provide: SupabaseClientService, useValue: mockSupabase },
        { provide: AuthService, useValue: mockAuthService }
      ]
    });
    service = TestBed.inject(CartService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should start empty', () => {
    expect(service.isEmpty()).toBe(true);
    expect(service.count()).toBe(0);
    expect(service.subtotal()).toBe(0);
  });

  it('should add items and update count/subtotal', () => {
    service.add(mockProduct(), 2);
    expect(service.count()).toBe(2);
    expect(service.subtotal()).toBe(20);
    expect(service.isEmpty()).toBe(false);
  });

  it('should update quantity for existing product', () => {
    service.add(mockProduct(), 1);
    service.add(mockProduct(), 3);
    expect(service.count()).toBe(4);
  });

  it('should remove items', () => {
    service.add(mockProduct(), 2);
    service.remove(mockProduct().id);
    expect(service.isEmpty()).toBe(true);
  });

  it('should update quantity', () => {
    service.add(mockProduct(), 1);
    service.updateQuantity(mockProduct().id, 5);
    expect(service.count()).toBe(5);
  });

  it('should remove item when quantity is set to 0 or less', () => {
    service.add(mockProduct(), 3);
    service.updateQuantity(mockProduct().id, 0);
    expect(service.isEmpty()).toBe(true);
  });

  it('should clear the cart', () => {
    service.add(mockProduct(), 2);
    service.clear();
    expect(service.isEmpty()).toBe(true);
  });

  it('should ignore non-positive quantities in add', () => {
    service.add(mockProduct(), 0);
    expect(service.isEmpty()).toBe(true);
    service.add(mockProduct(), -1);
    expect(service.isEmpty()).toBe(true);
  });

  it('should not persist when updating quantity of unknown product', () => {
    service.add(mockProduct(), 1);
    const before = localStorage.getItem(CART_STORAGE_KEY);
    service.updateQuantity('unknown', 3);
    expect(service.count()).toBe(1);
    expect(localStorage.getItem(CART_STORAGE_KEY)).toEqual(before);
  });

  it('should persist cart to localStorage', () => {
    service.add(mockProduct(), 2);
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!)).toHaveLength(1);
  });

  it('should restore cart from localStorage', () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ product: mockProduct(), quantity: 3 }]));
    const newService = TestBed.runInInjectionContext(() => new CartService());
    expect(newService.count()).toBe(3);
  });

  it('should calculate delivery fee', () => {
    expect(service.getDeliveryFee(350)).toBe(350);
  });

  it('should calculate total with delivery fee and discount', () => {
    service.add(mockProduct(), 2); // subtotal = 20
    expect(service.calculateTotal(350, 5)).toBe(365); // 20 + 350 - 5
    expect(service.calculateTotal(350, 500)).toBe(0); // clamped to 0
  });

  describe('server sync', () => {
    it('should persist to server with product tenant_id when user is authenticated', async () => {
      mockUserSignal.set({ id: 'u1' } as User);
      service.add(mockProduct(), 2);

      // allow async saveCartToServer to run
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockSupabase.upsertCalls.length).toBeGreaterThan(0);
      const [payload] = mockSupabase.upsertCalls[0] as [Record<string, unknown>];
      expect(payload['tenant_id']).toBe('t1');
      expect(payload['user_id']).toBe('u1');
      expect(payload['items']).toEqual([
        {
          productId: 'p1',
          name: 'Test Product',
          price: 10,
          imageUrl: '',
          unit: 'unidad',
          quantity: 2
        }
      ]);
    });

    it('should load server cart when user authenticates and cart has a tenant', async () => {
      const serverItems: PersistedCartItem[] = [
        { productId: 'p1', name: 'Test Product', price: 10, imageUrl: '', unit: 'unidad', quantity: 7 }
      ];
      mockSupabase.setSingleResponse({ items: serverItems });

      // Pre-populate local cart so tenant is known
      service.add(mockProduct(), 2);

      mockUserSignal.set({ id: 'u1' } as User);

      // allow effect to run
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Server quantity (7) is higher than local (2), so it should merge
      expect(service.count()).toBe(7);
    });

    it('should not load server cart when there is no local tenant', async () => {
      mockSupabase.setSingleResponse({ items: [] });
      mockUserSignal.set({ id: 'u1' } as User);

      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(mockSupabase.singleCalls.length).toBe(0);
      expect(service.isEmpty()).toBe(true);
    });

    it('should clear cart when adding a product from a different tenant', () => {
      service.add(mockProduct(), 2);
      expect(service.count()).toBe(2);

      service.add(otherTenantProduct, 1);
      expect(service.count()).toBe(1);
      expect(service.items()[0].product.tenantId).toBe('t2');
    });

    it('should clear server cart when clearing the last item', async () => {
      mockUserSignal.set({ id: 'u1' } as User);
      service.add(mockProduct(), 1);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(mockSupabase.upsertCalls.length).toBeGreaterThan(0);

      service.remove(mockProduct().id);
      await new Promise((resolve) => setTimeout(resolve, 10));

      const lastUpsert = mockSupabase.upsertCalls[mockSupabase.upsertCalls.length - 1] as [Record<string, unknown>];
      expect(lastUpsert[0]['tenant_id']).toBe('t1');
      expect(lastUpsert[0]['items']).toEqual([]);
    });

    it('should clear server cart when clearing the cart', async () => {
      mockUserSignal.set({ id: 'u1' } as User);
      service.add(mockProduct(), 2);
      await new Promise((resolve) => setTimeout(resolve, 10));

      service.clear();
      await new Promise((resolve) => setTimeout(resolve, 10));

      const lastUpsert = mockSupabase.upsertCalls[mockSupabase.upsertCalls.length - 1] as [Record<string, unknown>];
      expect(lastUpsert[0]['tenant_id']).toBe('t1');
      expect(lastUpsert[0]['items']).toEqual([]);
    });
  });
});
