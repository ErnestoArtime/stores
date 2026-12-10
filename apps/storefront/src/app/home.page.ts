import { Component, inject, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader, IonFooter, IonIcon } from '@ionic/angular/standalone';
import { AuthService, CartService, CatalogFacade, ToastService, SupabaseClientService, StoreImageDirective, StoreChoiceComponent } from '@stores/data-access';
import { Product } from '@stores/domain';
import { MoneyPipe } from '@stores/ui';

@Component({
  selector: 'stores-home', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IonContent, IonHeader, IonFooter, IonIcon, StoreImageDirective, StoreChoiceComponent, MoneyPipe],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss'
})
export class HomePage {
  readonly cart = inject(CartService);
  readonly facade = inject(CatalogFacade);
  private readonly toast = inject(ToastService);
  private readonly auth=inject(AuthService);
  private readonly supabase=inject(SupabaseClientService);
  readonly loyaltyPoints=signal<number|null>(null);
  constructor(){
    effect(()=>{
      const user=this.auth.user();const tenant=this.facade.tenant();
      this.loyaltyPoints.set(null);
      if(user&&this.supabase.configured&&tenant.features.loyalty){
        void this.supabase.client.rpc('get_my_loyalty',{p_tenant:tenant.id}).then(({data,error})=>{
          if(!error&&data&&this.auth.user()?.id===user.id&&this.facade.tenant().id===tenant.id)this.loyaltyPoints.set(Number((data as Record<string,unknown>)['points']||0));
        });
      }
    });
  }
  get storeChoices() { return [{ value: '', label: 'Todas las sucursales' }, ...this.facade.stores().map(store => ({ value: store.id, label: store.name }))]; }
  readonly search = signal('');
  readonly categoryId = signal('');
  readonly storeId = signal('');
  readonly visibleProducts = computed(() => this.facade.products().filter(product =>
    product.status === 'active' && (!this.categoryId() || product.categoryId === this.categoryId()) &&
    (!this.storeId() || product.storeId === this.storeId()) &&
    `${product.name} ${product.description} ${product.sku}`.toLowerCase().includes(this.search().trim().toLowerCase())
  ));

  add(product: Product) {
    this.cart.add(product);
    if (this.cart.error()) this.toast.error(this.cart.error()!);
  }

  supportUrl() {
    return this.facade.buildWhatsappOrderUrl('');
  }
}
