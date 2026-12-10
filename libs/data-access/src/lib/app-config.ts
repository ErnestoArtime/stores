import { InjectionToken } from '@angular/core';

export interface RuntimeConfig {
  production: boolean;
  tenantSlug: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  app?: 'storefront' | 'admin' | 'platform';
  selfHosted?: boolean;
  smtpConfigured?: boolean;
}

export const RUNTIME_CONFIG = new InjectionToken<RuntimeConfig>('RUNTIME_CONFIG');

/** Local storage paths must work on both the admin and storefront origins. */
export function resolveProductImageUrl(value: string, selfHosted = false): string {
  if (!selfHosted) return value;
  try {
    const url = new URL(value);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.pathname.startsWith('/storage/v1/object/public/products/')) return url.pathname;
  } catch { /* Relative paths and external catalog images stay unchanged. */ }
  return value;
}

export function resolveRuntimeConfig(defaults: RuntimeConfig, app: RuntimeConfig['app']): RuntimeConfig {
  const runtime = (globalThis as typeof globalThis & { STORES_CONFIG?: Partial<RuntimeConfig> }).STORES_CONFIG;
  const config: RuntimeConfig = { ...defaults, ...runtime, app };
  if (runtime?.selfHosted && typeof location !== 'undefined') config.supabaseUrl = location.origin;
  if (app === 'storefront' && typeof location !== 'undefined') {
    const slug = new URLSearchParams(location.search).get('tenant');
    if (slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      sessionStorage.setItem('stores-tenant', slug);
      config.tenantSlug = slug;
    } else {
      config.tenantSlug = sessionStorage.getItem('stores-tenant') || config.tenantSlug;
    }
  }
  if (config.production && (!config.supabaseUrl || !config.supabasePublishableKey)) {
    throw new Error('El servicio de datos no esta disponible. Reintenta en unos instantes.');
  }
  return config;
}
