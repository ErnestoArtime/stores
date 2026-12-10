import { Injectable, inject, signal, computed } from '@angular/core';
import { Session, User } from '@supabase/supabase-js';
import { StaffProfile, demoTenant } from '@stores/domain';
import { RUNTIME_CONFIG } from './app-config';
import { SupabaseClientService } from './supabase.client';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseClientService);
  private readonly config = inject(RUNTIME_CONFIG);

  private readonly _user = signal<User | null>(null);
  private readonly _session = signal<Session | null>(null);
  private readonly _profile = signal<StaffProfile | null>(null);
  private readonly _isSuperadmin = signal(false);
  private readonly _loading = signal(true);

  readonly user = this._user.asReadonly();
  readonly session = this._session.asReadonly();
  readonly profile = this._profile.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly isAuthenticated = computed(() => !!this._user());
  readonly isStaff = computed(() => !!this._profile() && this._profile()!.active);
  readonly isSuperadmin = computed(() => this._isSuperadmin());
  private initPromise: Promise<void>;

  constructor() {
    this.initPromise = this.init();
  }

  private async init(): Promise<void> {
    if (!this.supabase.configured) {
      this._loading.set(false);
      return;
    }

    const { data: { session } } = await this.supabase.client.auth.getSession();
    this._session.set(session);
    this._user.set(session?.user ?? null);

    if (session?.user) {
      await this.loadProfile(session.user.id);
    }

    this.supabase.client.auth.onAuthStateChange((event, session) => {
      this._session.set(session);
      this._user.set(session?.user ?? null);

      if (session?.user) {
        if (event !== 'INITIAL_SESSION') void this.loadProfile(session.user.id);
      } else {
        this._profile.set(null);
        this._isSuperadmin.set(false);
      }
    });

    this._loading.set(false);
  }

  async signInWithEmail(email: string, password: string): Promise<{ error?: string }> {
    if (!this.supabase.configured) {
      if (this.config.production) return { error: 'Servicio de acceso no disponible' };
      if (!email.trim() || !password) {
        return { error: 'Ingresa correo y contrasena' };
      }

      this._user.set({ id: 'demo-admin', email } as User);
      this._profile.set({
        id: 'demo-admin',
        tenantId: demoTenant.id,
        fullName: 'Administrador demo',
        email,
        role: 'owner',
        active: true
      });
      return {};
    }

    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: error.message };
    }
    const { data: { user } } = await this.supabase.client.auth.getUser();
    this._user.set(user);
    if (user) await this.loadProfile(user.id);
    return {};
  }

  async signUp(email: string, password: string): Promise<{ error?: string; needsConfirmation?: boolean }> {
    if (!this.supabase.configured) return {error:'El registro requiere el servicio de acceso.'};
    const {data,error} = await this.supabase.client.auth.signUp({email:email.trim(),password});
    if (error) return {error:error.message};
    if (data.session) {
      this._session.set(data.session);
      this._user.set(data.user);
    }
    return {needsConfirmation:!data.session};
  }

  async continueAsGuest():Promise<{error?:string}>{
    if(!this.supabase.configured)return {error:'Servicio de acceso no disponible'};
    const {data,error}=await this.supabase.client.auth.signInAnonymously();
    if(error)return {error:error.message};
    this._session.set(data.session);this._user.set(data.user);this._profile.set(null);
    return {};
  }

  async changePassword(password: string): Promise<{error?:string}> {
    if(password.length<10) return {error:'Usa al menos 10 caracteres.'};
    const {error}=await this.supabase.client.auth.updateUser({password});
    return error?{error:error.message}:{};
  }

  async signInWithOtp(email: string): Promise<{ error?: string }> {
    if (!this.supabase.configured) {
      return { error: 'Supabase no configurado' };
    }

    const { error } = await this.supabase.client.auth.signInWithOtp({ email });
    if (error) {
      return { error: error.message };
    }
    return {};
  }

  async verifyOtp(email: string, token: string): Promise<{ error?: string }> {
    if (!this.supabase.configured) {
      return { error: 'Supabase no configurado' };
    }

    const { error } = await this.supabase.client.auth.verifyOtp({ email, token, type: 'email' });
    if (error) {
      return { error: error.message };
    }
    return {};
  }

  async waitUntilReady(): Promise<void> {
    await this.initPromise;
  }

  async signOut(): Promise<void> {
    if (!this.supabase.configured) {
      this._user.set(null);
      this._session.set(null);
      this._profile.set(null);
      this._isSuperadmin.set(false);
      return;
    }
    await this.supabase.client.auth.signOut();
    this._user.set(null);
    this._session.set(null);
    this._profile.set(null);
    this._isSuperadmin.set(false);
  }

  async loadProfile(userId?: string): Promise<void> {
    if (!this.supabase.configured) {
      return;
    }

    const id = userId ?? this._user()?.id;
    if (!id) {
      return;
    }

    const [profileResult, superadminResult] = await Promise.all([
      this.supabase.client.from('profiles').select('*').eq('id', id).single(),
      this.supabase.client.from('superadmins').select('id').eq('id', id).single()
    ]);

    if (!profileResult.error && profileResult.data) {
      this._profile.set({
        id: profileResult.data.id,
        tenantId: profileResult.data.tenant_id,
        fullName: profileResult.data.full_name,
        email: profileResult.data.email,
        role: profileResult.data.role,
        active: profileResult.data.active
      });
    } else {
      this._profile.set(null);
    }

    this._isSuperadmin.set(!!superadminResult.data);
  }

  hasRole(...roles: StaffProfile['role'][]): boolean {
    const profile = this._profile();
    if (!profile || !profile.active) {
      return false;
    }
    return roles.includes(profile.role);
  }
}
