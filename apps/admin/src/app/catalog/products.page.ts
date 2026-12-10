import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CatalogFacade, SupabaseClientService, ToastService, StoreImageDirective } from '@stores/data-access';
import { AdminShellComponent, PageHeaderComponent } from '@stores/shared/shell';
import { Product } from '@stores/domain';
import { MoneyPipe } from '@stores/ui';

@Component({
  selector: 'admin-products',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MoneyPipe, AdminShellComponent, PageHeaderComponent, StoreImageDirective],
  template: `
    <stores-admin-shell [tenant]="facade.tenant()">
      <stores-page-header section="Catalogo" title="Productos" [hasActions]="true">
        <div actions>
          <button type="button" routerLink="/catalog/products/new" class="primary">Nuevo producto</button>
        </div>
      </stores-page-header>

      <section class="panel" *ngIf="facade.features().import">
        <h2>Importar catalogo CSV</h2>
        <p>Cabecera: sku,name,price,stock,unit. Los SKU existentes se actualizan. Hasta 500 productos por archivo.</p>
        <input type="file" accept=".csv,text/csv" (change)="readCsv($event)" aria-label="Archivo CSV de productos" />
        <select [(ngModel)]="importStoreId" aria-label="Sucursal destino"><option value="">Selecciona sucursal</option><option *ngFor="let store of facade.stores()" [value]="store.id">{{ store.name }}</option></select>
        <div *ngIf="preview">
          <p>{{ preview.validRows }} filas validas · {{ preview.issues.length }} incidencias</p>
          <p class="import-error" *ngFor="let issue of preview.issues">Fila {{ issue.row }}: {{ issue.message }}</p>
          <button class="primary" (click)="importCsv()" [disabled]="importing() || !importStoreId || preview.issues.length > 0 || preview.products.length === 0">{{ importing() ? 'Importando…' : 'Confirmar importacion' }}</button>
        </div>
      </section>

        <section class="filters">
          <input
            type="text"
            placeholder="Buscar por nombre o SKU..."
            [(ngModel)]="search"
            (ngModelChange)="filterProducts()"
          />
          <select [(ngModel)]="statusFilter" (ngModelChange)="filterProducts()">
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="draft">Borradores</option>
            <option value="archived">Archivados</option>
          </select>
        </section>

        <section class="panel">
          <table>
            <thead>
              <tr>
                <th>Imagen</th>
                <th>Nombre</th>
                <th>SKU</th>
                <th>Precio</th>
                <th>Stock</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let product of filteredProducts()">
                <td>
                  <img [storesImage]="product.imageUrl" [alt]="product.name" class="product-thumb" />
                </td>
                <td>
                  <strong>{{ product.name }}</strong>
                  <small>{{ product.description }}</small>
                </td>
                <td>{{ product.sku }}</td>
                <td>{{ product.price | storeMoney: facade.tenant().currency }}</td>
                <td>
                  <span [class.low-stock]="product.stock <= 5">{{ product.stock }} {{ product.unit }}</span>
                </td>
                <td>
                  <span class="status" [class]="product.status">{{ product.status }}</span>
                </td>
                <td>
                  <div class="row-actions">
                    <a [routerLink]="['/catalog/products', product.id, 'edit']">Editar</a>
                    <button type="button" class="link" (click)="archive(product)">
                      {{ product.status === 'archived' ? 'Activar' : 'Archivar' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="empty" *ngIf="filteredProducts().length === 0">
            No se encontraron productos.
          </div>
        </section>
    </stores-admin-shell>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; color: #111827; background: #f3f4f6; }
    .panel__header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    button { min-height: 40px; padding: 0 14px; border: 1px solid #d1d5db; border-radius: 8px; background: white; color: #111827; font-weight: 800; cursor: pointer; }
    button.primary { border-color: #0f766e; background: #0f766e; color: white; }
    button.link { border: none; background: none; color: #0f766e; padding: 0; min-height: auto; font-weight: 600; }
    .actions { display: flex; gap: 10px; }
    .filters { display: flex; gap: 12px; }
    .filters input, .filters select { padding: 10px 12px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 0.9rem; }
    .filters input { flex: 1; }
    .panel { padding: 18px; border: 1px solid #e5e7eb; border-radius: 8px; background: white; box-shadow: 0 16px 45px rgba(17, 24, 39, 0.05); }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 12px 10px; border-bottom: 1px solid #e5e7eb; text-align: left; vertical-align: middle; }
    th { color: #6b7280; font-size: 0.76rem; text-transform: uppercase; }
    td strong, td small { display: block; }
    .product-thumb { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; }
    .status { display: inline-flex; padding: 4px 8px; border-radius: 6px; font-size: 0.78rem; font-weight: 700; }
    .status.active { background: #ecfdf5; color: #0f766e; }
    .status.draft { background: #fffbeb; color: #b45309; }
    .status.archived { background: #f3f4f6; color: #6b7280; }
    .low-stock { color: #b91c1c; font-weight: 700; }
    .row-actions { display: flex; gap: 12px; }
    .row-actions a { color: #0f766e; text-decoration: none; font-weight: 600; }
    .empty { padding: 32px; text-align: center; color: #6b7280; }
    a { text-decoration: none; color: inherit; }
  `]
})
export class ProductsPage {
  private readonly supabase = inject(SupabaseClientService);
  private readonly toast = inject(ToastService);
  readonly importing = signal(false);
  importStoreId = '';
  preview: ReturnType<CatalogFacade['previewProductCsv']> | null = null;

  async readCsv(event: Event): Promise<void> {
    const file=(event.target as HTMLInputElement).files?.[0];
    if(!file)return;
    if(file.size>1024*1024){this.toast.error('El archivo no puede superar 1 MB.');return;}
    this.preview=this.facade.previewProductCsv(await file.text());
    if(this.preview.products.length>500){this.toast.error('Importa hasta 500 productos por archivo.');this.preview=null;}
  }
  async importCsv():Promise<void>{
    if(!this.preview||this.preview.issues.length||!this.importStoreId||this.importing())return;
    this.importing.set(true);
    try{
      const {data,error}=await this.supabase.client.functions.invoke('process-product-import',{body:{tenant_id:this.facade.tenant().id,store_id:this.importStoreId,rows:this.preview.products}});
      if(error){const detail=await error.context?.json?.().catch(()=>null);throw new Error(detail?.error||error.message);}
      this.toast.success(`${data.imported} creados y ${data.updated} actualizados`);
      await this.facade.loadProducts();await this.facade.loadCategories();this.filterProducts();this.preview=null;
    }catch(e){this.toast.error(e instanceof Error?e.message:'No se pudo importar');}finally{this.importing.set(false);}
  }
  readonly facade = inject(CatalogFacade);
  private readonly router = inject(Router);

  search = '';
  statusFilter = 'all';
  readonly filteredProducts = signal<Product[]>(this.facade.products());

  filterProducts(): void {
    const term = this.search.toLowerCase();
    this.filteredProducts.set(
      this.facade.products().filter((p) => {
        const matchesSearch = !term || p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term);
        const matchesStatus = this.statusFilter === 'all' || p.status === this.statusFilter;
        return matchesSearch && matchesStatus;
      })
    );
  }

  async archive(product: Product): Promise<void> {
    const newStatus = product.status === 'archived' ? 'active' : 'archived';
    await this.facade.updateProduct(product.id, { status: newStatus as Product['status'] });
    this.filterProducts();
  }
}
