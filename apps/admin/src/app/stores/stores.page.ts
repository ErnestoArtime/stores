import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CatalogFacade, SupabaseClientService, ToastService, StoreImageDirective } from '@stores/data-access';
import { StoreService } from '@stores/features/tenant';
import { AdminShellComponent, PageHeaderComponent } from '@stores/shared/shell';
import { StoreLocation } from '@stores/domain';

@Component({
  selector: 'admin-stores',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminShellComponent, PageHeaderComponent, StoreImageDirective],
  template: `
    <stores-admin-shell [tenant]="facade.tenant()">
      <stores-page-header section="Operaciones" title="Sucursales" [hasActions]="true"><div actions><button (click)="newStore()">Nueva sucursal</button></div></stores-page-header>

      <form class="panel store-form" *ngIf="editing()" (ngSubmit)="save()">
        <h2>{{ editingId ? 'Editar sucursal' : 'Nueva sucursal' }}</h2>
        <label>Nombre<input [(ngModel)]="form.name" name="name" required /></label>
        <label>Direccion<input [(ngModel)]="form.address" name="address" required /></label>
        <label>Ciudad<input [(ngModel)]="form.city" name="city" required /></label>
        <label>Municipio<input [(ngModel)]="form.municipality" name="municipality" required /></label>
        <label>Telefono<input [(ngModel)]="form.phone" name="phone" type="tel" /></label>
        <label>Tiempo de entrega (min)<input [(ngModel)]="form.deliveryMinutes" name="minutes" type="number" min="1" required /></label>
        <label>URL de portada<input [(ngModel)]="form.coverUrl" name="cover" type="url" /></label>
        <label>Estado<select [(ngModel)]="form.openNow" name="open"><option [ngValue]="true">Abierta</option><option [ngValue]="false">Cerrada</option></select></label>
        <div><button type="submit" [disabled]="saving()">Guardar sucursal</button><button type="button" (click)="editing.set(false)">Cancelar</button></div>
      </form>

        <section class="stores-grid">
          <article class="store-card" *ngFor="let store of facade.stores()">
            <img [storesImage]="store.coverUrl" [alt]="store.name" />
            <div class="store-card__body">
              <div>
                <h3>{{ store.name }}</h3>
                <p>{{ store.address }} · {{ store.municipality }}</p>
              </div>
              <span class="badge" [class.closed]="!store.openNow">
                {{ store.openNow ? 'Online' : 'Cerrada' }}
              </span>
              <div class="store-card__meta">
                <span>Rating: {{ store.rating }}</span>
                <span>{{ store.deliveryMinutes }} min ETA</span>
                <span>{{ store.type }}</span>
              </div>
              <button (click)="editStore(store)">Editar</button>
            </div>
          </article>
        </section>

        <section class="panel" *ngIf="facade.stores().length === 0">
          <div class="empty">No hay sucursales configuradas.</div>
        </section>
    </stores-admin-shell>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; color: #111827; background: #f3f4f6; }
    .stores-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px,100%), 1fr)); gap: 16px; }
    .store-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.store-form h2,.store-form>div{grid-column:1/-1}label{display:grid;gap:6px;font-size:.85rem}input,select{box-sizing:border-box;width:100%;padding:10px;border:1px solid #d1d5db;border-radius:6px}button{padding:10px 14px;border:1px solid #d1d5db;border-radius:6px;background:white;color:#0f766e;cursor:pointer;font-weight:700;margin:10px 8px 0 0}button:disabled{opacity:.5}@media(max-width:600px){.store-form{grid-template-columns:minmax(0,1fr)}}
    .store-card { border: 1px solid #e5e7eb; border-radius: 8px; background: white; overflow: hidden; box-shadow: 0 16px 45px rgba(17, 24, 39, 0.05); }
    .store-card img { width: 100%; height: 160px; object-fit: cover; }
    .store-card__body { padding: 14px; }
    .store-card__body h3 { margin: 0 0 4px; }
    .store-card__body p { margin: 0; color: #6b7280; font-size: 0.84rem; }
    .badge { display: inline-flex; padding: 4px 8px; border-radius: 6px; background: #ecfdf5; color: #0f766e; font-size: 0.78rem; font-weight: 700; margin-top: 8px; }
    .badge.closed { background: #fef2f2; color: #b91c1c; }
    .store-card__meta { display: flex; gap: 16px; margin-top: 10px; font-size: 0.8rem; color: #6b7280; }
    .panel { padding: 18px; border: 1px solid #e5e7eb; border-radius: 8px; background: white; }
    .empty { padding: 32px; text-align: center; color: #6b7280; }
    a { text-decoration: none; color: inherit; }
  `]
})
export class StoresPage {
  readonly facade = inject(CatalogFacade);
  private readonly storeService=inject(StoreService);
  private readonly supabase=inject(SupabaseClientService);
  private readonly toast=inject(ToastService);
  readonly editing=signal(false);readonly saving=signal(false);editingId='';
  form={name:'',address:'',city:'',municipality:'',phone:'',deliveryMinutes:60,coverUrl:'',openNow:true};
  newStore():void{this.editingId='';this.form={name:'',address:'',city:'',municipality:'',phone:'',deliveryMinutes:60,coverUrl:'',openNow:true};this.editing.set(true);}
  editStore(store:StoreLocation):void{this.editingId=store.id;this.form={name:store.name,address:store.address,city:store.city,municipality:store.municipality,phone:store.phone,deliveryMinutes:store.deliveryMinutes,coverUrl:store.coverUrl,openNow:store.openNow};this.editing.set(true);}
  async save():Promise<void>{
    this.saving.set(true);
    try{
      if(this.editingId){const {error}=await this.supabase.client.from('store_locations').update({name:this.form.name,address:this.form.address,city:this.form.city,municipality:this.form.municipality,phone:this.form.phone,delivery_minutes:this.form.deliveryMinutes,cover_url:this.form.coverUrl,open_now:this.form.openNow}).eq('id',this.editingId);if(error)throw error;}
      else {const store=await this.storeService.createStore({...this.form,tenantId:this.facade.tenant().id,type:'mixed',rating:5,fulfillment:['delivery','pickup']});if(!store)throw new Error('No se pudo crear la sucursal. Revisa los datos o los limites del plan.');}
      await this.facade.loadStores();this.editing.set(false);this.toast.success('Sucursal guardada');
    }catch(e){this.toast.error(e instanceof Error?e.message:'No se pudo guardar');}finally{this.saving.set(false);}
  }
}
