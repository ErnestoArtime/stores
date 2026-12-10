import { CommonModule } from '@angular/common';
import { Component, inject, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CatalogFacade } from '@stores/data-access';
import { AdminShellComponent, PageHeaderComponent } from '@stores/shared/shell';
import { ORDER_STATUS_LABELS, MoneyPipe } from '@stores/ui';
import { Order } from '@stores/domain';

@Component({
  selector: 'admin-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MoneyPipe, AdminShellComponent, PageHeaderComponent],
  template: `
    <stores-admin-shell [tenant]="facade.tenant()">
      <stores-page-header section="Operaciones" title="Pedidos" [hasActions]="true">
        <div actions class="header-actions">
          <span>{{ filteredOrders().length }} pedidos</span>
          <button type="button" (click)="exportCsv()" [disabled]="filteredOrders().length === 0">Exportar CSV</button>
        </div>
      </stores-page-header>

      <section class="filters">
        <label>
          <span>Buscar</span>
          <input type="search" [(ngModel)]="search" (ngModelChange)="applyFilters()" placeholder="Codigo, cliente o telefono" />
        </label>
        <label>
          <span>Estado</span>
        <select [(ngModel)]="statusFilter" (ngModelChange)="applyFilters()">
          <option value="all">Todos los estados</option>
          <option value="placed">Pendientes</option>
          <option value="confirmed">Confirmados</option>
          <option value="picking">En preparacion</option>
          <option value="on_route">En camino</option>
          <option value="delivered">Entregados</option>
          <option value="cancelled">Cancelados</option>
        </select>
        </label>
        <label>
          <span>Desde</span>
          <input type="date" [(ngModel)]="fromDate" (ngModelChange)="applyFilters()" />
        </label>
        <label>
          <span>Hasta</span>
          <input type="date" [(ngModel)]="toDate" (ngModelChange)="applyFilters()" />
        </label>
        <button type="button" class="clear" (click)="clearFilters()" [disabled]="!hasActiveFilters()">Limpiar</button>
      </section>

      <section class="feedback error" *ngIf="error()" role="alert">
        <span>{{ error() }}</span>
        <button type="button" (click)="reload()">Reintentar</button>
      </section>

      <section class="panel" [attr.aria-busy]="loading()">
        <div class="loading" *ngIf="loading()">Cargando pedidos…</div>
        <div class="table-wrap" *ngIf="!loading()">
          <table>
          <thead>
            <tr>
              <th>Codigo</th>
              <th>Cliente</th>
              <th>Zona</th>
              <th>Estado</th>
              <th>Total</th>
              <th>Fecha</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let order of filteredOrders()">
              <td>{{ order.code }}</td>
              <td>
                <strong>{{ order.customerName }}</strong>
                <small>{{ order.customerPhone }}</small>
              </td>
              <td>{{ order.deliveryZone }}</td>
              <td><span class="status" [class]="order.status">{{ labels[order.status] }}</span></td>
              <td>{{ order.total | storeMoney: facade.tenant().currency }}</td>
              <td>{{ order.placedAt | date:'short' }}</td>
              <td>
                <a [routerLink]="['/orders', order.id]">Ver detalle</a>
              </td>
            </tr>
          </tbody>
          </table>
        </div>
        <div class="empty" *ngIf="!loading() && filteredOrders().length === 0">
          <strong>No encontramos pedidos</strong>
          <span>Prueba con otros filtros o limpia la busqueda.</span>
        </div>
      </section>
    </stores-admin-shell>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; color: #111827; background: #f3f4f6; }
    .header-actions { display: flex; align-items: center; gap: 12px; color: #6b7280; font-size: 0.84rem; font-weight: 700; }
    .filters { display: grid; grid-template-columns: minmax(220px, 1fr) repeat(3, minmax(150px, auto)) auto; align-items: end; gap: 12px; margin-bottom: 16px; }
    .filters label { display: grid; gap: 6px; color: #4b5563; font-size: 0.76rem; font-weight: 800; }
    .filters input, .filters select { width: 100%; min-height: 42px; padding: 10px 12px; border: 1px solid #d1d5db; border-radius: 8px; background: white; color: #111827; font-size: 0.9rem; }
    button { min-height: 40px; padding: 0 14px; border: 1px solid #d1d5db; border-radius: 8px; background: white; color: #111827; font-weight: 800; cursor: pointer; white-space: nowrap; }
    button:hover:not(:disabled) { background: #f9fafb; }
    button:focus-visible, input:focus-visible, select:focus-visible, a:focus-visible { outline: 3px solid #5eead4; outline-offset: 2px; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .panel { padding: 18px; border: 1px solid #e5e7eb; border-radius: 8px; background: white; box-shadow: 0 16px 45px rgba(17, 24, 39, 0.05); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 12px 10px; border-bottom: 1px solid #e5e7eb; text-align: left; vertical-align: middle; }
    th { color: #6b7280; font-size: 0.76rem; text-transform: uppercase; }
    td { font-variant-numeric: tabular-nums; }
    td strong, td small { display: block; }
    .status { display: inline-flex; padding: 4px 8px; border-radius: 6px; font-size: 0.78rem; font-weight: 700; }
    .status.placed { background: #fffbeb; color: #b45309; }
    .status.confirmed { background: #eff6ff; color: #1d4ed8; }
    .status.picking { background: #f0fdf4; color: #15803d; }
    .status.on_route { background: #faf5ff; color: #7c3aed; }
    .status.delivered { background: #ecfdf5; color: #0f766e; }
    .status.cancelled { background: #fef2f2; color: #b91c1c; }
    a { color: #0f766e; text-decoration: none; font-weight: 600; }
    .feedback { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; padding: 12px 14px; border-radius: 8px; }
    .feedback.error { border: 1px solid #fecaca; background: #fef2f2; color: #991b1b; }
    .loading { padding: 32px; text-align: center; color: #6b7280; }
    .empty { display: grid; gap: 6px; padding: 40px 20px; text-align: center; color: #6b7280; }
    .empty strong { color: #374151; }
    @media (max-width: 1100px) { .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } .filters .clear { justify-self: start; } }
    @media (max-width: 680px) { .filters { grid-template-columns: minmax(0, 1fr); } .header-actions span { display: none; } .panel { padding: 12px; } }
  `]
})
export class OrdersPage implements OnInit {
  readonly facade = inject(CatalogFacade);
  readonly labels = ORDER_STATUS_LABELS;

  search = '';
  statusFilter = 'all';
  fromDate = '';
  toDate = '';
  readonly filteredOrders = signal<Order[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    await this.facade.loadOrdersForAdmin();
    this.error.set(this.facade.error());
    this.applyFilters();
    this.loading.set(false);
  }

  applyFilters(): void {
    const term = this.search.trim().toLowerCase();
    const from = this.fromDate ? new Date(`${this.fromDate}T00:00:00`) : null;
    const to = this.toDate ? new Date(`${this.toDate}T23:59:59.999`) : null;
    this.filteredOrders.set(
      this.facade.filteredOrders().filter((o) => {
        const placedAt = new Date(o.placedAt);
        const matchesSearch = !term || [o.code, o.customerName, o.customerPhone].some((value) => value.toLowerCase().includes(term));
        const matchesStatus = this.statusFilter === 'all' || o.status === this.statusFilter;
        const matchesFrom = !from || placedAt >= from;
        const matchesTo = !to || placedAt <= to;
        return matchesSearch && matchesStatus && matchesFrom && matchesTo;
      })
    );
  }

  hasActiveFilters(): boolean {
    return Boolean(this.search || this.statusFilter !== 'all' || this.fromDate || this.toDate);
  }

  clearFilters(): void {
    this.search = '';
    this.statusFilter = 'all';
    this.fromDate = '';
    this.toDate = '';
    this.applyFilters();
  }

  exportCsv(): void {
    const header = ['Codigo', 'Cliente', 'Telefono', 'Zona', 'Estado', 'Total', 'Fecha'];
    const rows = this.filteredOrders().map((order) => [
      order.code,
      order.customerName,
      order.customerPhone,
      order.deliveryZone,
      this.labels[order.status],
      order.total,
      order.placedAt
    ]);
    const csv = [header, ...rows].map((row) => row.map((value) => this.escapeCsv(value)).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private escapeCsv(value: string | number): string {
    const text = String(value);
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  }
}
