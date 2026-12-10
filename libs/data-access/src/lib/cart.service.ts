import { Injectable, inject, signal, computed, effect, untracked } from '@angular/core';
import { Product } from '@stores/domain';
import { SupabaseClientService } from './supabase.client';
import { AuthService } from './auth.service';

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface PersistedCartItem {
  productId: string;
  name: string;
  price: number;
  imageUrl: string;
  unit: string;
  quantity: number;
}

const CART_STORAGE_KEY = 'stores_cart_v1';

function getTenantId(items: CartItem[]): string | undefined {
  return items[0]?.product.tenantId;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly supabase = inject(SupabaseClientService);
  private readonly auth = inject(AuthService);

  private readonly _items = signal<CartItem[]>(this.loadFromStorage());
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly items = this._items.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly count = computed(() => this._items().reduce((sum, item) => sum + item.quantity, 0));
  readonly subtotal = computed(() =>
    this._items().reduce((sum, item) => sum + item.product.price * item.quantity, 0)
  );
  readonly isEmpty = computed(() => this._items().length === 0);

  constructor() {
    effect(() => {
      const user = this.auth.user();
      // Read the current cart snapshot without making the effect depend on items.
      const tenantId = getTenantId(untracked(() => this._items()));
      if (user && this.supabase.configured && tenantId) {
        this.loadCartFromServer(user.id, tenantId).catch(() => {});
      }
    });
  }

  private loadFromStorage(): CartItem[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as CartItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(this._items()));
    } catch {
      // Storage may be disabled or full; cart still works in memory.
    }
  }

  private async loadCartFromServer(userId: string, tenantId: string): Promise<void> {
    if (!this.supabase.configured || !tenantId) return;

    this._loading.set(true);
    const { data, error } = await this.supabase.client
      .from('carts')
      .select('items')
      .eq('user_id', userId)
      .eq('tenant_id', tenantId)
      .single();

    if (error || !data) {
      this._loading.set(false);
      return;
    }

    const items = (data.items as unknown as PersistedCartItem[]) || [];
    // LocalStorage remains the source of truth for full product details.
    // The server cart is only used to merge quantities for products already present locally.
    const localItems = this._items();
    const merged = [...localItems];

    for (const serverItem of items) {
      const existing = merged.find((i) => i.product.id === serverItem.productId);
      if (existing) {
        existing.quantity = Math.max(existing.quantity, serverItem.quantity);
      }
    }

    this._items.set(merged);
    this.persist();
    this._loading.set(false);
  }

  private async saveCartToServer(tenantId?: string): Promise<void> {
    if (!this.supabase.configured) return;
    const user = this.auth.user();
    if (!user) return;

    const resolvedTenantId = tenantId ?? getTenantId(this._items());
    if (!resolvedTenantId) return;

    const items: PersistedCartItem[] = this._items().map((item) => ({
      productId: item.product.id,
      name: item.product.name,
      price: item.product.price,
      imageUrl: item.product.imageUrl,
      unit: item.product.unit,
      quantity: item.quantity
    }));

    await this.supabase.client.from('carts').upsert(
      {
        user_id: user.id,
        tenant_id: resolvedTenantId,
        items: items as unknown as never,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id,tenant_id' }
    );
  }

  add(product: Product, quantity = 1): void {
    if (!Number.isInteger(quantity) || quantity <= 0) return;
    this._error.set(null);
    const currentTenant = getTenantId(this._items());
    if (currentTenant && currentTenant !== product.tenantId) {
      // Different tenant: reset cart so catalogs are not mixed.
      this.clear(false);
    }
    const currentStore = this._items()[0]?.product.storeId;
    if (currentStore && currentStore !== product.storeId) {
      this._error.set('Completa o vacia el carrito antes de comprar en otra sucursal.');
      return;
    }
    const existingQuantity = this._items().find(item => item.product.id === product.id)?.quantity || 0;
    if (existingQuantity + quantity > product.stock) {
      this._error.set(`Solo hay ${product.stock} unidades disponibles de ${product.name}.`);
      return;
    }
    this._items.update((items) => {
      const existing = items.find((i) => i.product.id === product.id);
      if (existing) {
        return items.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [...items, { product, quantity }];
    });
    this.persist();
    this.saveCartToServer().catch(() => {});
  }

  remove(productId: string): void {
    const tenantId = getTenantId(this._items());
    const before = this._items().length;
    this._items.update((items) => items.filter((i) => i.product.id !== productId));
    if (this._items().length !== before) {
      this.persist();
      this.saveCartToServer(this._items().length === 0 ? tenantId : undefined).catch(() => {});
    }
  }

  updateQuantity(productId: string, quantity: number): void {
    if (!Number.isInteger(quantity)) return;
    if (quantity <= 0) {
      this.remove(productId);
      return;
    }
    const before = this._items().find((i) => i.product.id === productId);
    if (before && quantity > before.product.stock) {
      this._error.set(`Solo hay ${before.product.stock} unidades disponibles.`);
      return;
    }
    this._items.update((items) =>
      items.map((i) => (i.product.id === productId ? { ...i, quantity } : i))
    );
    if (before) {
      this.persist();
      this.saveCartToServer().catch(() => {});
    }
  }

  clear(persistServer = true): void {
    const tenantId = getTenantId(this._items());
    if (this._items().length === 0) return;
    this._items.set([]);
    this.persist();
    if (persistServer) {
      this.saveCartToServer(tenantId).catch(() => {});
    }
  }

  getDeliveryFee(zoneFee: number): number {
    return zoneFee;
  }

  calculateTotal(zoneFee: number, discount = 0): number {
    return Math.max(this.subtotal() + zoneFee - discount, 0);
  }
}
