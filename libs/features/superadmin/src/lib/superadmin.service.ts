import { Injectable, inject, signal } from '@angular/core';
import { Tenant, TenantFeatures, TenantLimits, TenantBilling } from '@stores/domain';
import { SupabaseClientService, Json } from '@stores/data-access';

export interface TenantRow extends Tenant {}

@Injectable({ providedIn: 'root' })
export class SuperadminService {
  private readonly supabase = inject(SupabaseClientService);

  private readonly _tenants = signal<TenantRow[]>([]);
  readonly tenants = this._tenants.asReadonly();

  async loadTenants(): Promise<void> {
    if (!this.supabase.configured) {
      return;
    }

    const { data, error } = await this.supabase.client
      .from('tenants')
      .select('*, tenant_billing(status,current_period_end)')
      .order('name');

    if (error || !data) {
      return;
    }

    this._tenants.set(
      data.map((row) => {
        const billing = row.tenant_billing as unknown as { status: TenantBilling['status']; current_period_end:string|null } | null;
        return {
          id: row.id,
          slug: row.slug,
          name: row.name,
          legalName: row.legal_name,
          plan: row.plan as Tenant['plan'],
          currency: row.currency as Tenant['currency'],
          supportPhone: row.support_phone ?? '',
          supportWhatsapp: row.support_whatsapp ?? '',
          branding: {
            primaryColor: row.primary_color,
            accentColor: row.accent_color,
            logoUrl: row.logo_url ?? undefined,
            heroImageUrl: row.hero_image_url ?? ''
          },
          features: this.parseFeatures(row.features),
          limits: this.parseLimits(row.limits),
          settings: this.parseSettings(row.settings),
          billing: { plan: row.plan as Tenant['plan'], status: billing?.status || 'active',currentPeriodEnd:billing?.current_period_end||undefined }
        };
      })
    );
  }

  async updateTenant(
    tenantId: string,
    updates: { plan?: Tenant['plan']; features?: TenantFeatures; limits?: TenantLimits; status?: TenantBilling['status']; periodEnd?:string|null }
  ): Promise<void> {
    if (!this.supabase.configured) {
      return;
    }

    const current = this._tenants().find(tenant => tenant.id === tenantId);
    if (!current) throw new Error('Agencia no encontrada');
    const limits = updates.limits || current.limits;
    const {error} = await this.supabase.client.rpc('configure_subscription', {
      p_tenant:tenantId, p_plan:updates.plan || current.plan, p_status:updates.status || current.billing?.status || 'active',
      p_limits:{max_products:limits.maxProducts,max_stores:limits.maxStores,max_orders_per_month:limits.maxOrdersPerMonth,max_staff:limits.maxStaff},
      p_features:(updates.features || current.features) as unknown as Json,
      p_period_end:updates.periodEnd===undefined?current.billing.currentPeriodEnd||null:updates.periodEnd
    });
    if (error) throw new Error(error.message);
    await this.loadTenants();
  }

  private parseFeatures(raw?: unknown): TenantFeatures {
    const defaults: TenantFeatures = {
      delivery: true,
      loyalty: true,
      promotions: true,
      import: true,
      dispatch: true,
      analytics: true
    };
    if (!raw || typeof raw !== 'object') return defaults;
    const f = raw as Record<string, boolean>;
    return {
      delivery: f['delivery'] ?? defaults.delivery,
      loyalty: f['loyalty'] ?? defaults.loyalty,
      promotions: f['promotions'] ?? defaults.promotions,
      import: f['import'] ?? defaults.import,
      dispatch: f['dispatch'] ?? defaults.dispatch,
      analytics: f['analytics'] ?? defaults.analytics
    };
  }

  private parseLimits(raw?: unknown): TenantLimits {
    const defaults: TenantLimits = {
      maxProducts: 1000,
      maxStores: 10,
      maxOrdersPerMonth: 5000,
      maxStaff: 20
    };
    if (!raw || typeof raw !== 'object') return defaults;
    const l = raw as Record<string, number>;
    return {
      maxProducts: l['max_products'] ?? defaults.maxProducts,
      maxStores: l['max_stores'] ?? defaults.maxStores,
      maxOrdersPerMonth: l['max_orders_per_month'] ?? defaults.maxOrdersPerMonth,
      maxStaff: l['max_staff'] ?? defaults.maxStaff
    };
  }

  private parseSettings(raw?: unknown): Tenant['settings'] {
    const defaults: Tenant['settings'] = {
      businessHours: { open: '08:00', close: '20:00', days: [1, 2, 3, 4, 5, 6] },
      deliveryWindowOptions: ['Hoy 12:00 - 14:00', 'Hoy 18:00 - 20:00', 'Manana 09:00 - 12:00'],
      paymentMethods: ['cash', 'transfer', 'pos'],
      notificationChannels: ['whatsapp']
    };
    if (!raw || typeof raw !== 'object') return defaults;
    const s = raw as Record<string, unknown>;
    return {
      businessHours: (s['business_hours'] as Tenant['settings']['businessHours']) ?? defaults.businessHours,
      deliveryWindowOptions: (s['delivery_window_options'] as string[]) ?? defaults.deliveryWindowOptions,
      paymentMethods: (s['payment_methods'] as string[]) ?? defaults.paymentMethods,
      notificationChannels: (s['notification_channels'] as Tenant['settings']['notificationChannels']) ?? defaults.notificationChannels
    };
  }
}
