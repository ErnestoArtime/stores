import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TenantService } from './tenant.service';
import { demoTenant } from '@stores/domain';
import { SupabaseClientService, RUNTIME_CONFIG } from '@stores/data-access';

function createMockSupabase(overrides: Record<string, unknown> = {}) {
  const defaults = {
    configured: true,
    client: {
      from: () => ({
        select: () => ({
          eq: () => ({ single: () => Promise.resolve({ data: null, error: null }) })
        })
      })
    }
  };
  return { ...defaults, ...overrides } as unknown as SupabaseClientService;
}

describe('TenantService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TenantService,
        { provide: SupabaseClientService, useValue: createMockSupabase() },
        { provide: RUNTIME_CONFIG, useValue: { supabaseUrl: 'http://test', supabaseAnonKey: 'test', tenantSlug: 'demo' } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function createService(): TenantService {
    return TestBed.runInInjectionContext(() => new TenantService());
  }

  it('starts with demo tenant', () => {
    const service = createService();
    expect(service.tenant().id).toBe(demoTenant.id);
    expect(service.tenant().name).toBe(demoTenant.name);
  });

  it('parses features with defaults', () => {
    const service = createService();
    expect((service as any).parseFeatures(null).delivery).toBe(true);
    expect((service as any).parseFeatures(null).analytics).toBe(true);
  });

  it('parses features from object', () => {
    const service = createService();
    const features = (service as any).parseFeatures({ delivery: false, loyalty: true });
    expect(features.delivery).toBe(false);
    expect(features.loyalty).toBe(true);
  });

  it('parses limits with defaults', () => {
    const service = createService();
    expect((service as any).parseLimits(null).maxProducts).toBe(1000);
    expect((service as any).parseLimits(null).maxStaff).toBe(20);
  });

  it('parses limits from object', () => {
    const service = createService();
    const limits = (service as any).parseLimits({ max_products: 500, max_staff: 5 });
    expect(limits.maxProducts).toBe(500);
    expect(limits.maxStaff).toBe(5);
  });

  it('parses settings with defaults', () => {
    const service = createService();
    const settings = (service as any).parseSettings(null);
    expect(settings.businessHours.open).toBe('08:00');
    expect(settings.paymentMethods).toContain('cash');
  });

  it('parses settings from object', () => {
    const service = createService();
    const settings = (service as any).parseSettings({
      business_hours: { open: '07:00', close: '21:00', days: [1, 2] },
      payment_methods: ['transfer']
    });
    expect(settings.businessHours.open).toBe('07:00');
    expect(settings.paymentMethods).toEqual(['transfer']);
  });

  it('parses billing with defaults', () => {
    const service = createService();
    const billing = (service as any).parseBilling(null, 'starter');
    expect(billing.plan).toBe('starter');
    expect(billing.status).toBe('active');
  });

  it('parses billing from object', () => {
    const service = createService();
    const billing = (service as any).parseBilling({ plan: 'enterprise', status: 'trialing', current_period_end: '2026-12-31' }, 'starter');
    expect(billing.plan).toBe('enterprise');
    expect(billing.status).toBe('trialing');
    expect(billing.currentPeriodEnd).toBe('2026-12-31');
  });

  it('loads tenant by slug from Supabase', async () => {
    const mockSupabase = createMockSupabase({
      client: {
        from: () => ({
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: 'tenant-123',
                  slug: 'test-store',
                  name: 'Test Store',
                  legal_name: 'Test Store SRL',
                  plan: 'growth',
                  currency: 'USD',
                  support_phone: null,
                  support_whatsapp: null,
                  primary_color: '#123456',
                  accent_color: '#abcdef',
                  logo_url: null,
                  hero_image_url: '',
                  features: { delivery: true, loyalty: false },
                  limits: { max_products: 500, max_stores: 2 },
                  settings: { payment_methods: ['cash'] },
                  tenant_billing: { plan: 'growth', status: 'active', current_period_end: null },
                  created_at: '2026-01-01',
                  updated_at: '2026-01-01'
                },
                error: null
              })
            })
          })
        })
      }
    });

    TestBed.overrideProvider(SupabaseClientService, { useValue: mockSupabase });
    const service = createService();
    await service.loadTenantBySlug('test-store');

    const tenant = service.tenant();
    expect(tenant.id).toBe('tenant-123');
    expect(tenant.slug).toBe('test-store');
    expect(tenant.name).toBe('Test Store');
    expect(tenant.plan).toBe('growth');
    expect(tenant.currency).toBe('USD');
    expect(tenant.features.delivery).toBe(true);
    expect(tenant.features.loyalty).toBe(false);
    expect(tenant.limits.maxProducts).toBe(500);
    expect(tenant.billing.plan).toBe('growth');
  });

  it('does not crash when Supabase is not configured', async () => {
    const mockSupabase = createMockSupabase({ configured: false });
    TestBed.overrideProvider(SupabaseClientService, { useValue: mockSupabase });
    const service = createService();
    await expect(service.loadTenantBySlug('test-store')).resolves.toBeUndefined();
    expect(service.tenant().id).toBe(demoTenant.id);
  });
});
