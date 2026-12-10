import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CatalogFacade, RealtimeService, ToastService, SupabaseClientService } from '@stores/data-access';
import { OrderService } from '@stores/features/orders';
import { AdminShellComponent, PageHeaderComponent } from '@stores/shared/shell';
import { Order } from '@stores/domain';
import { ORDER_STATUS_LABELS, MoneyPipe } from '@stores/ui';

@Component({
  selector: 'admin-dispatch',
  standalone: true,
  imports: [CommonModule, FormsModule, MoneyPipe, AdminShellComponent, PageHeaderComponent],
  template: `
    <stores-admin-shell [tenant]="facade.tenant()">
      <stores-page-header section="Despacho" title="Gestion de pedidos y rutas" [hasActions]="true">
        <div actions class="tabs">
            <button [class.active]="activeTab() === 'orders'" (click)="activeTab.set('orders')">Pedidos</button>
            <button [class.active]="activeTab() === 'couriers'" (click)="activeTab.set('couriers')">Mensajeros</button>
            <button [class.active]="activeTab() === 'routes'" (click)="activeTab.set('routes')">Rutas</button>
            <button [class.active]="activeTab() === 'zones'" (click)="activeTab.set('zones')">Zonas</button>
          </div>
        </stores-page-header>
          <div class="route-builder" *ngIf="selectedOrderIds().size > 0">
            <strong>{{ selectedOrderIds().size }} pedidos para ruta</strong>
            <select [(ngModel)]="routeCourier" aria-label="Mensajero de la ruta"><option value="">Selecciona mensajero</option><option *ngFor="let courier of facade.couriers()" [value]="courier.id">{{ courier.fullName }}</option></select>
            <input [(ngModel)]="routeZone" placeholder="Nombre de la ruta o zona" aria-label="Nombre de la ruta" />
            <button (click)="createRoute()" [disabled]="!routeCourier || !routeZone || savingConfig()">Crear ruta y enviar</button>
          </div>

        <section class="feedback error" *ngIf="error()" role="alert">
          <span>{{ error() }}</span>
          <button type="button" (click)="loadOperationalData()">Reintentar</button>
        </section>

        <section class="panel" *ngIf="activeTab() === 'orders'" [attr.aria-busy]="loading()">
          <div class="panel__header">
            <div>
              <p>Cola de despacho</p>
              <h2>Pedidos pendientes</h2>
            </div>
          </div>
          <div class="loading" *ngIf="loading()">Cargando cola de despacho…</div>
          <div class="table-wrap" *ngIf="!loading()">
          <table>
            <thead>
              <tr>
                <th>Ruta</th>
                <th>Codigo</th>
                <th>Cliente</th>
                <th>Zona</th>
                <th>Estado</th>
                <th>Mensajero</th>
                <th>Total</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let order of pendingOrders()">
                <td><input *ngIf="order.status === 'picking'" type="checkbox" [checked]="selectedOrderIds().has(order.id)" (change)="toggleRouteOrder(order.id)" [attr.aria-label]="'Agregar ' + order.code + ' a ruta'" /></td>
                <td>{{ order.code }}</td>
                <td>
                  <strong>{{ order.customerName }}</strong>
                  <small>{{ order.customerPhone }}</small>
                </td>
                <td>{{ order.deliveryZone }}</td>
                <td><span class="status" [class]="order.status">{{ labels[order.status] }}</span></td>
                <td>{{ courierName(order.assignedCourierId) }}</td>
                <td>{{ order.total | storeMoney: facade.tenant().currency }}</td>
                <td>
                  <div class="row-actions">
                    <button *ngIf="order.status === 'placed'" (click)="updateStatus(order, 'confirmed')" [disabled]="isSaving(order.id)">Confirmar</button>
                    <button *ngIf="order.status === 'confirmed'" (click)="updateStatus(order, 'picking')" [disabled]="isSaving(order.id)">Preparar</button>
                    <div class="assign" *ngIf="order.status === 'picking' && facade.couriers().length > 0">
                      <select [(ngModel)]="selectedCouriers[order.id]" [disabled]="isSaving(order.id)" [attr.aria-label]="'Mensajero para ' + order.code">
                        <option value="">Mensajero</option>
                        <option *ngFor="let courier of facade.couriers()" [value]="courier.id">{{ courier.fullName }} ({{ openOrderCount(courier.id) }})</option>
                      </select>
                      <button class="primary" (click)="assignCourier(order)" [disabled]="!selectedCouriers[order.id] || isSaving(order.id)">Asignar y enviar</button>
                    </div>
                    <button *ngIf="order.status === 'picking' && facade.couriers().length === 0" (click)="updateStatus(order, 'on_route')" [disabled]="isSaving(order.id)">Enviar sin mensajero</button>
                    <button *ngIf="order.status === 'on_route'" (click)="updateStatus(order, 'delivered')" [disabled]="isSaving(order.id)">Entregar</button>
                    <button class="danger" *ngIf="order.status !== 'delivered' && order.status !== 'cancelled'" (click)="updateStatus(order, 'cancelled')" [disabled]="isSaving(order.id)">Cancelar</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          </div>
          <div class="empty" *ngIf="pendingOrders().length === 0">No hay pedidos pendientes.</div>
        </section>

        <section class="panel" *ngIf="activeTab() === 'couriers'">
          <div class="panel__header">
            <div>
              <p>Mensajeros</p>
              <h2>Estado de mensajeros activos</h2>
            </div>
          </div>
          <div class="courier-list">
            <div class="courier-card" *ngFor="let courier of facade.couriers()">
              <div class="courier-info">
                <strong>{{ courier.fullName }}</strong>
                <small>{{ courier.phone }}</small>
              </div>
              <div class="courier-meta">
                <span class="zone">{{ courier.currentZone }}</span>
                <span class="orders">{{ openOrderCount(courier.id) }} pedidos abiertos</span>
              </div>
              <span class="status-badge" [class.active]="courier.active">
                {{ courier.active ? 'Activo' : 'Inactivo' }}
              </span>
            </div>
            <div class="empty" *ngIf="facade.couriers().length === 0">Agrega tu primer mensajero para asignar entregas.</div>
          </div>
          <form class="config-form" (ngSubmit)="addCourier()">
            <h3>Nuevo mensajero</h3>
            <label>Nombre<input [(ngModel)]="courierForm.name" name="courierName" required /></label>
            <label>Telefono<input [(ngModel)]="courierForm.phone" name="courierPhone" type="tel" placeholder="+5355551234" required /></label>
            <label>Zona habitual<input [(ngModel)]="courierForm.zone" name="courierZone" /></label>
            <button type="submit" [disabled]="savingConfig()">Guardar mensajero</button>
          </form>
        </section>

        <section class="panel" *ngIf="activeTab() === 'zones'">
          <h2>Zonas y tarifas de entrega</h2>
          <div class="courier-card" *ngFor="let zone of facade.deliveryZones()"><div class="courier-info"><strong>{{ zone.name }}</strong><small>{{ zone.municipalities.join(', ') }}</small></div><strong>{{ zone.fee | storeMoney: facade.tenant().currency }}</strong><span>{{ zone.etaMinutes }} min</span><button (click)="removeZone(zone.id)">Desactivar</button></div>
          <form class="config-form" (ngSubmit)="addZone()">
            <h3>Nueva zona de entrega</h3>
            <label>Nombre<input [(ngModel)]="zoneForm.name" name="zoneName" required /></label>
            <label>Tarifa<input [(ngModel)]="zoneForm.fee" name="fee" type="number" min="0" step="0.01" required /></label>
            <label>Tiempo estimado (min)<input [(ngModel)]="zoneForm.minutes" name="minutes" type="number" min="1" required /></label>
            <label>Municipios, separados por coma<input [(ngModel)]="zoneForm.municipalities" name="municipalities" /></label>
            <button type="submit" [disabled]="savingConfig()">Guardar zona</button>
          </form>
        </section>

        <section class="panel" *ngIf="activeTab() === 'routes'">
          <div class="panel__header">
            <div>
              <p>Rutas</p>
              <h2>Rutas activas de entrega</h2>
            </div>
          </div>
          <div class="route-card" *ngFor="let route of facade.routes()">
            <h3>{{ route.zoneName }}</h3>
            <ol class="route-stops">
              <li *ngFor="let stop of route.stops" [class.completed]="stop.status === 'delivered'">
                <span class="stop-code">{{ stop.code }}</span>
                <div class="stop-info">
                  <strong>{{ stop.customerName }}</strong>
                  <small>{{ stop.address }} · ETA {{ stop.etaMinutes }} min</small>
                </div>
                <span class="status" [class]="stop.status">{{ labels[stop.status] }}</span>
              </li>
            </ol>
          </div>
          <div class="empty" *ngIf="facade.routes().length === 0">No hay rutas activas.</div>
        </section>
    </stores-admin-shell>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; color: #111827; background: #f3f4f6; }
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; }
    .config-form,.route-builder{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin-top:22px;padding-top:18px;border-top:1px solid #e5e7eb}.config-form h3{width:100%;margin:0}.config-form label{display:grid;gap:6px;font-size:.84rem;min-width:130px;flex:1}.config-form input,.route-builder input,.route-builder select{box-sizing:border-box;max-width:100%;min-height:40px;padding:8px;border:1px solid #d1d5db;border-radius:6px}.config-form button,.route-builder button,.courier-card button{min-height:40px;padding:8px 12px;background:white;border:1px solid #d1d5db;border-radius:6px;color:#0f766e;font-weight:700;cursor:pointer}.route-builder{margin:0 0 16px;padding:14px;background:#f0fdfa}
    .tabs button { padding: 8px 16px; border: 1px solid #d1d5db; border-radius: 8px; background: white; color: #6b7280; font-weight: 700; cursor: pointer; }
    .tabs button.active { background: #0f766e; color: white; border-color: #0f766e; }
    button:focus-visible, select:focus-visible { outline: 3px solid #5eead4; outline-offset: 2px; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .panel { padding: 18px; border: 1px solid #e5e7eb; border-radius: 8px; background: white; box-shadow: 0 16px 45px rgba(17, 24, 39, 0.05); }
    .panel__header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
    .panel__header p { margin: 0 0 6px; font-size: 0.78rem; font-weight: 800; text-transform: uppercase; color: #6b7280; }
    .panel__header h2 { margin: 0; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 12px 10px; border-bottom: 1px solid #e5e7eb; text-align: left; vertical-align: middle; }
    th { color: #6b7280; font-size: 0.76rem; text-transform: uppercase; }
    td strong, td small { display: block; }
    .status { display: inline-flex; padding: 4px 8px; border-radius: 6px; font-size: 0.78rem; font-weight: 700; }
    .status.placed { background: #fffbeb; color: #b45309; }
    .status.confirmed { background: #eff6ff; color: #1d4ed8; }
    .status.picking { background: #f0fdf4; color: #15803d; }
    .status.on_route { background: #faf5ff; color: #7c3aed; }
    .status.delivered { background: #ecfdf5; color: #0f766e; }
    .status.cancelled { background: #fef2f2; color: #b91c1c; }
    td { font-variant-numeric: tabular-nums; }
    .row-actions, .assign { display: flex; align-items: center; gap: 8px; }
    .row-actions button { padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 6px; background: white; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
    .row-actions button:hover { background: #f3f4f6; }
    .row-actions button.danger { color: #b91c1c; border-color: #fca5a5; }
    .row-actions button.primary { border-color: #0f766e; background: #0f766e; color: white; }
    .assign select { min-height: 32px; max-width: 180px; border: 1px solid #d1d5db; border-radius: 6px; background: white; }
    .courier-list { display: grid; gap: 12px; }
    .courier-card { display: flex; align-items: center; gap: 16px; padding: 14px; border-radius: 8px; background: #f9fafb; }
    .courier-info { flex: 1; }
    .courier-info strong, .courier-info small { display: block; }
    .courier-meta { display: flex; gap: 12px; }
    .courier-meta .zone { padding: 4px 8px; border-radius: 6px; background: #fffbeb; color: #b45309; font-size: 0.78rem; font-weight: 700; }
    .courier-meta .orders { font-size: 0.84rem; color: #6b7280; }
    .status-badge { padding: 4px 8px; border-radius: 6px; font-size: 0.78rem; font-weight: 700; background: #f3f4f6; color: #6b7280; }
    .status-badge.active { background: #ecfdf5; color: #0f766e; }
    .route-card { margin-bottom: 20px; }
    .route-card h3 { margin: 0 0 10px; }
    .route-stops { padding-left: 20px; }
    .route-stops li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #e5e7eb; }
    .route-stops li.completed { opacity: 0.5; }
    .stop-code { padding: 4px 6px; border-radius: 4px; background: #fffbeb; color: #b45309; font-size: 0.75rem; font-weight: 900; }
    .stop-info { flex: 1; }
    .stop-info strong, .stop-info small { display: block; }
    .empty { padding: 32px; text-align: center; color: #6b7280; }
    .loading { padding: 32px; text-align: center; color: #6b7280; }
    .feedback { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; padding: 12px 14px; border-radius: 8px; }
    .feedback.error { border: 1px solid #fecaca; background: #fef2f2; color: #991b1b; }
    .feedback button { min-height: 36px; padding: 0 12px; border: 1px solid currentColor; border-radius: 6px; background: transparent; color: inherit; font-weight: 800; }
    a { text-decoration: none; color: inherit; }
    @media (max-width: 760px) { .tabs { max-width: 100%; overflow-x: auto; } .tabs button { white-space: nowrap; } .panel { padding: 12px; } .courier-card { align-items: flex-start; flex-wrap: wrap; } .courier-meta { order: 3; width: 100%; } }
  `]
})
export class DispatchPage implements OnInit, OnDestroy {
  readonly facade = inject(CatalogFacade);
  private readonly realtime = inject(RealtimeService);
  private readonly orderService = inject(OrderService);
  private readonly toast = inject(ToastService);
  private readonly supabase = inject(SupabaseClientService);

  readonly labels = ORDER_STATUS_LABELS;
  readonly activeTab = signal<'orders' | 'couriers' | 'routes' | 'zones'>('orders');
  readonly savingConfig = signal(false);
  readonly selectedOrderIds = signal(new Set<string>());
  routeCourier = ''; routeZone = '';
  courierForm = {name:'',phone:'',zone:''};
  zoneForm = {name:'',fee:0,minutes:60,municipalities:''};

  readonly pendingOrders = computed(() =>
    this.facade.orders().filter((order) => order.status !== 'delivered' && order.status !== 'cancelled')
  );
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly savingOrderIds = signal<Set<string>>(new Set());
  selectedCouriers: Record<string, string> = {};

  async ngOnInit(): Promise<void> {
    await this.loadOperationalData();
    this.realtime.setOrders(this.facade.orders());
    this.realtime.subscribeToOrders(this.facade.tenant().id, (event, order) => {
      if (event === 'INSERT') this.orderService.addOrderToState(order);
      if (event === 'UPDATE') this.orderService.updateOrderInState(order);
    });
  }

  async loadOperationalData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    await Promise.all([
      this.facade.loadOrdersForAdmin(),
      this.facade.loadCouriers(),
      this.facade.loadRoutes()
    ]);
    this.error.set(this.facade.error());
    this.loading.set(false);
  }

  ngOnDestroy(): void {
    this.realtime.unsubscribe();
  }

  async updateStatus(order: Order, newStatus: Order['status']): Promise<void> {
    this.setSaving(order.id, true);
    const updated = await this.orderService.updateOrderStatus(order.id, newStatus);
    this.setSaving(order.id, false);
    if (updated) {
      this.toast.success(`Pedido ${order.code}: ${this.labels[newStatus]}`);
    } else {
      this.toast.error(`No se pudo actualizar ${order.code}`);
    }
  }

  async assignCourier(order: Order): Promise<void> {
    const courierId = this.selectedCouriers[order.id];
    if (!courierId) return;

    this.setSaving(order.id, true);
    const updated = await this.orderService.assignCourier(order.id, courierId);
    this.setSaving(order.id, false);
    if (updated) {
      this.toast.success(`${this.courierName(courierId)} asignado a ${order.code}`);
    } else {
      this.toast.error(`No se pudo asignar el mensajero a ${order.code}`);
    }
  }

  courierName(courierId?: string): string {
    if (!courierId) return 'Sin asignar';
    return this.facade.couriers().find((courier) => courier.id === courierId)?.fullName ?? 'Mensajero asignado';
  }

  openOrderCount(courierId: string): number {
    return this.facade.orders().filter((order) =>
      order.assignedCourierId === courierId && order.status !== 'delivered' && order.status !== 'cancelled'
    ).length;
  }

  isSaving(orderId: string): boolean {
    return this.savingOrderIds().has(orderId);
  }

  private setSaving(orderId: string, saving: boolean): void {
    this.savingOrderIds.update((current) => {
      const next = new Set(current);
      saving ? next.add(orderId) : next.delete(orderId);
      return next;
    });
  }

  toggleRouteOrder(id:string):void{this.selectedOrderIds.update(current=>{const next=new Set(current);next.has(id)?next.delete(id):next.add(id);return next;});}
  async createRoute():Promise<void>{
    this.savingConfig.set(true);
    try{const {error}=await this.supabase.client.rpc('create_delivery_route',{p_tenant:this.facade.tenant().id,p_courier:this.routeCourier,p_zone:this.routeZone,p_orders:[...this.selectedOrderIds()]});if(error)throw error;this.selectedOrderIds.set(new Set());await this.loadOperationalData();this.toast.success('Ruta creada y pedidos enviados');}catch(e){this.toast.error(e instanceof Error?e.message:'No se pudo crear la ruta');}finally{this.savingConfig.set(false);}
  }
  async addCourier():Promise<void>{
    this.savingConfig.set(true);
    try{const {error}=await this.supabase.client.from('couriers').insert({tenant_id:this.facade.tenant().id,full_name:this.courierForm.name.trim(),phone:this.courierForm.phone.trim(),current_zone:this.courierForm.zone,active:true});if(error)throw error;this.courierForm={name:'',phone:'',zone:''};await this.facade.loadCouriers();this.toast.success('Mensajero guardado');}catch(e){this.toast.error(e instanceof Error?e.message:'No se pudo guardar');}finally{this.savingConfig.set(false);}
  }
  async addZone():Promise<void>{
    this.savingConfig.set(true);
    try{const {error}=await this.supabase.client.from('delivery_zones').insert({tenant_id:this.facade.tenant().id,name:this.zoneForm.name.trim(),fee:this.zoneForm.fee,eta_minutes:this.zoneForm.minutes,municipalities:this.zoneForm.municipalities.split(',').map(value=>value.trim()).filter(Boolean),active:true});if(error)throw error;this.zoneForm={name:'',fee:0,minutes:60,municipalities:''};await this.facade.loadDeliveryZones();this.toast.success('Zona guardada');}catch(e){this.toast.error(e instanceof Error?e.message:'No se pudo guardar');}finally{this.savingConfig.set(false);}
  }
  async removeZone(id:string):Promise<void>{const {error}=await this.supabase.client.from('delivery_zones').update({active:false}).eq('id',id);if(error)this.toast.error(error.message);else await this.facade.loadDeliveryZones();}
}
