import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonHeader } from '@ionic/angular/standalone';
import { CartService, CatalogFacade, SupabaseClientService, StoreImageDirective, StoreChoiceComponent, parseCheckoutReceipt } from '@stores/data-access';
import { MoneyPipe } from '@stores/ui';

@Component({
  selector: 'stores-checkout', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IonContent, IonHeader, StoreImageDirective, StoreChoiceComponent, MoneyPipe],
  templateUrl: './checkout.page.html',
  styleUrl: './checkout.page.scss'
})
export class CheckoutPage {
  readonly cart = inject(CartService);
  readonly facade = inject(CatalogFacade);
  private readonly router = inject(Router);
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
  private readonly requestKey = sessionStorage.getItem('stores-checkout-key') || crypto.randomUUID();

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

  async placeOrder(): Promise<void> {
    if (!this.isFormValid() || this.submitting()) return;
    sessionStorage.setItem('stores-checkout-key', this.requestKey);

    this.error.set('');
    this.submitting.set(true);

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
    const orderPayload = {
      tenant_id: this.facade.tenant().id,
      idempotency_key: this.requestKey,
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

    if (!this.supabase.configured) {
      const code = `ORD-${Date.now().toString(36).toUpperCase()}`;
      this.orderCode.set(code);
      this.orderCreated.set(true);
      this.cart.clear();
      this.submitting.set(false);
      return;
    }

    try {
      const { data, error } = await this.supabase.client.functions.invoke('create-order', {
        body: orderPayload
      });

      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        this.error.set(detail?.error || error.message || 'Error al crear el pedido');
        this.submitting.set(false);
        return;
      }

      const receipt = parseCheckoutReceipt(data);
      if (!receipt) {
        this.error.set('No pudimos confirmar tu pedido. Conservamos tus datos y el carrito: puedes reintentar sin crear otro pedido.');
        return;
      }
      this.orderCode.set(receipt.code);
      this.confirmedTotal.set(receipt.total);
      this.orderCreated.set(true);
      this.cart.clear();
      sessionStorage.removeItem('stores-checkout-key');
    } catch {
      this.error.set('Se perdió la conexión. Tus datos siguen aquí; reintenta para confirmar el mismo pedido.');
    } finally {
      this.submitting.set(false);
    }
  }
}
