import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader } from '@ionic/angular/standalone';
import { AuthService, CartService, CatalogFacade, SupabaseClientService, StoreImageDirective, StoreChoiceComponent, parseCheckoutReceipt } from '@stores/data-access';
import { MoneyPipe } from '@stores/ui';

type PendingOrder = { key: string; digest: string };
const previousStorageKey = 'stores-checkout-key';

@Component({
  selector: 'stores-checkout', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IonContent, IonHeader, StoreImageDirective, StoreChoiceComponent, MoneyPipe],
  templateUrl: './checkout.page.html',
  styleUrl: './checkout.page.scss'
})
export class CheckoutPage {
  readonly cart = inject(CartService);
  readonly facade = inject(CatalogFacade);
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseClientService);

  customerName = '';
  customerPhone = '';
  deliveryAddress = '';
  deliveryZone = '';
  deliveryWindow = '';
  paymentMethod = 'cash';
  couponCode = '';

  get zoneChoices() { return this.facade.deliveryZones().map(zone => ({ value: zone.id, label: zone.name + ' · ' + zone.fee + ' ' + this.facade.tenant().currency + ' · ' + zone.etaMinutes + ' min' })); }
  get windowChoices() { return this.facade.tenant().settings.deliveryWindowOptions.map(value => ({ value, label: value })); }
  get paymentChoices() {
    const labels: Record<string,string> = { cash: 'Efectivo', transfer: 'Transferencia', pos: 'Tarjeta al entregar' };
    return this.facade.tenant().settings.paymentMethods.map(value => ({ value, label: labels[value] || value }));
  }
  get tipChoices() { return [{ value: 0, label: 'Sin propina' }, ...[5,10,15].map(percent => ({ value: this.roundToTwoDecimals(this.cart.subtotal() * percent / 100), label: percent + '% · ' + this.roundToTwoDecimals(this.cart.subtotal() * percent / 100) + ' ' + this.facade.tenant().currency }))]; }

  constructor() {
    this.pending.set(this.readPending());
    const settings = this.facade.tenant().settings;
    const windows = settings.deliveryWindowOptions;
    const methods = settings.paymentMethods;
    if (windows.length > 0) {
      this.deliveryWindow = windows[0];
    }
    if (methods.length > 0) {
      this.paymentMethod = methods[0];
    }
  }

  readonly submitting = signal(false);
  readonly error = signal('');
  readonly orderCreated = signal(false);
  readonly orderCode = signal('');
  readonly confirmedTotal = signal<number | null>(null);
  readonly pending = signal<PendingOrder | null>(null);
  readonly recoveredAddress = signal('');
  readonly recoveredPrevious = signal(false);
  readonly recoveredLines = signal<{ name: string; quantity: number }[]>([]);

  private get storageKey(): string {
    return `stores-pending-order:${this.facade.tenant().id}:${this.auth.user()?.id ?? 'guest'}`;
  }

  private readPending(): PendingOrder | null {
    try {
      const raw = sessionStorage.getItem(this.storageKey);
      if (raw) {
        const value = JSON.parse(raw);
        if (typeof value?.key === 'string' && typeof value?.digest === 'string') return value;
      }
      const previous = sessionStorage.getItem(previousStorageKey);
      return previous ? { key: previous, digest: '' } : null;
    } catch { return null; }
  }

  private remember(value: PendingOrder | null): void {
    this.pending.set(value);
    try {
      if (value) sessionStorage.setItem(this.storageKey, JSON.stringify(value));
      else {
        sessionStorage.removeItem(this.storageKey);
        sessionStorage.removeItem(previousStorageKey);
      }
    } catch { /* Keep the in-memory attempt when storage is unavailable. */ }
  }

  private async digest(payload: object): Promise<string> {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  tipAmount = 0;
  discount = 0;

  selectedZoneFee(): number {
    const zone = this.facade.deliveryZones().find((z) => z.id === this.deliveryZone);
    return zone?.fee || 0;
  }

  orderTotal(): number {
    const zoneFee = this.facade.features().delivery ? this.selectedZoneFee() : 0;
    return Math.max(this.cart.subtotal() + zoneFee - this.discount + this.tipAmount, 0);
  }

  roundToTwoDecimals(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private normalizePhone(phone: string): string {
    return phone.replace(/\s/g, '');
  }

  private isValidPhone(phone: string): boolean {
    return /^\+[1-9]\d{1,14}$/.test(phone);
  }

  isFormValid(): boolean {
    const deliveryValid = this.facade.features().delivery
      ? this.deliveryZone.length > 0 && this.deliveryWindow.length > 0
      : true;
    const normalizedPhone = this.normalizePhone(this.customerPhone);
    return (
      this.customerName.trim().length > 0 &&
      this.customerPhone.trim().length > 0 &&
      this.isValidPhone(normalizedPhone) &&
      this.deliveryAddress.trim().length > 0 &&
      deliveryValid &&
      this.paymentMethod.length > 0 &&
      !this.cart.isEmpty() &&
      this.facade.stores().length > 0
    );
  }

  increaseQty(productId: string): void {
    const item = this.cart.items().find((i) => i.product.id === productId);
    if (item) {
      this.cart.updateQuantity(productId, item.quantity + 1);
    }
  }

  decreaseQty(productId: string): void {
    const item = this.cart.items().find((i) => i.product.id === productId);
    if (item && item.quantity > 1) {
      this.cart.updateQuantity(productId, item.quantity - 1);
    }
  }

  private orderPayload() {
    const zoneFee = this.selectedZoneFee();

    const orderLines = this.cart.items().map((item) => ({
      productId: item.product.id,
      name: item.product.name,
      quantity: item.quantity,
      unitPrice: item.product.price,
      imageUrl: item.product.imageUrl
    }));

    const hasDelivery = this.facade.features().delivery;
    const storeId = this.cart.items()[0]?.product.storeId ?? '';
    return {
      tenant_id: this.facade.tenant().id,
      store_id: storeId,
      customer_name: this.customerName,
      customer_phone: this.normalizePhone(this.customerPhone),
      delivery_address: this.deliveryAddress,
      delivery_zone: hasDelivery ? this.deliveryZone : null,
      delivery_window: hasDelivery ? this.deliveryWindow : null,
      payment_method: this.paymentMethod,
      subtotal: this.cart.subtotal(),
      delivery_fee: hasDelivery ? zoneFee : 0,
      discount: this.discount,
      tip_amount: this.tipAmount,
      total: this.orderTotal(),
      lines: orderLines,
      coupon_code: this.couponCode || null
    };

  }

  private async checkPrevious(attempt: PendingOrder): Promise<void> {
    const customer = this.auth.user();
    if (!customer) {
      this.error.set('Vuelve a iniciar sesión con la misma cuenta para comprobar el pedido anterior.');
      return;
    }
    const { data, error } = await this.supabase.client.from('orders')
      .select('code,total,delivery_address,order_items(name,quantity)')
      .eq('tenant_id', this.facade.tenant().id).eq('customer_id', customer.id)
      .eq('idempotency_key', attempt.key).maybeSingle();
    if (error || !data) {
      this.error.set('Todavía no podemos confirmar el pedido anterior. No enviamos los cambios ni vaciamos tu carrito. Vuelve a comprobarlo o consulta con la tienda.');
      return;
    }
    const receipt = parseCheckoutReceipt(data);
    if (!receipt) {
      this.error.set('El pedido anterior aún no tiene un recibo válido. No enviamos los cambios.');
      return;
    }
    this.recoveredAddress.set(data.delivery_address);
    this.recoveredLines.set(data.order_items ?? []);
    this.recoveredPrevious.set(true);
    this.orderCode.set(receipt.code);
    this.confirmedTotal.set(receipt.total);
    this.orderCreated.set(true);
    this.remember(null);
  }

  async placeOrder(): Promise<void> {
    if (this.submitting() || (!this.pending() && !this.isFormValid())) return;
    this.error.set('');
    this.submitting.set(true);
    if (!this.supabase.configured) {
      this.orderCode.set(`ORD-${Date.now().toString(36).toUpperCase()}`);
      this.orderCreated.set(true);
      this.cart.clear();
      this.submitting.set(false);
      return;
    }

    try {
      const orderPayload = this.orderPayload();
      const digest = await this.digest(orderPayload);
      const pending = this.pending();
      if (pending && pending.digest !== digest) {
        await this.checkPrevious(pending);
        return;
      }

      const attempt = pending ?? { key: crypto.randomUUID(), digest };
      this.remember(attempt);
      const { data, error } = await this.supabase.client.functions.invoke('create-order', {
        body: { ...orderPayload, idempotency_key: attempt.key }
      });
      if (error) {
        const response = error.context;
        const detail = await response?.json?.().catch(() => null);
        if (!pending && [400, 401, 403, 422].includes(response?.status)) this.remember(null);
        this.error.set(detail?.error || 'No pudimos confirmar tu pedido. No vuelvas a enviarlo como otro pedido.');
        return;
      }
      const receipt = parseCheckoutReceipt(data);
      if (!receipt) {
        this.error.set('No pudimos confirmar tu pedido. Conservamos el carrito; comprueba el pedido antes de enviarlo de nuevo.');
        return;
      }
      if (digest !== await this.digest(this.orderPayload())) {
        await this.checkPrevious(attempt);
        return;
      }
      this.orderCode.set(receipt.code);
      this.confirmedTotal.set(receipt.total);
      this.orderCreated.set(true);
      this.cart.clear();
      this.remember(null);
    } catch {
      this.error.set('No pudimos comprobar el pedido. Tus datos siguen aquí. Vuelve a intentarlo.');
    } finally {
      this.submitting.set(false);
    }
  }
}
