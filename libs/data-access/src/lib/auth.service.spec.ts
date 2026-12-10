import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { SupabaseClientService } from './supabase.client';
import { RUNTIME_CONFIG } from './app-config';
import { Session, User } from '@supabase/supabase-js';

interface MockSupabase {
  configured: boolean;
  client: {
    auth: {
      getSession: () => Promise<{ data: { session: Session | null }; error: Error | null }>;
      getUser: () => Promise<{ data: { user: User | null }; error: Error | null }>;
      onAuthStateChange: (_callback: (event: string, session: Session | null) => void) => { data: { subscription: { unsubscribe: () => void } } };
      signInWithPassword: (_credentials: { email: string; password: string }) => Promise<{ error: Error | null }>;
      signInWithOtp: (_credentials: { email: string }) => Promise<{ error: Error | null }>;
      signOut: () => Promise<{ error: Error | null }>;
    };
    from: (table: string) => {
      select: (_columns?: string) => {
        eq: (_col: string, _val: unknown) => {
          single: () => Promise<{ data: unknown; error: Error | null }>;
        };
      };
    };
  };
}

function createMockSupabase(): MockSupabase {
  return {
    configured: true,
    client: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signInWithPassword: async () => ({ error: null }),
        signInWithOtp: async () => ({ error: null }),
        signOut: async () => ({ error: null }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    },
  };
}

describe('AuthService', () => {
  let mockSupabase: MockSupabase;
  let onAuthStateChangeCallback: ((event: string, session: Session | null) => void) | null = null;

  function createService(): AuthService {
    return TestBed.runInInjectionContext(() => new AuthService());
  }

  beforeEach(() => {
    mockSupabase = createMockSupabase();
    onAuthStateChangeCallback = null;

    mockSupabase.client.auth.onAuthStateChange = (callback: (event: string, session: Session | null) => void) => {
      onAuthStateChangeCallback = callback;
      return { data: { subscription: { unsubscribe: () => {} } } };
    };

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: SupabaseClientService, useValue: mockSupabase },
        { provide: RUNTIME_CONFIG, useValue: { supabaseUrl: 'http://test', supabaseAnonKey: 'test', tenantSlug: 'demo' } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should not be authenticated initially when no session exists', async () => {
    const service = createService();
    await service.waitUntilReady();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
  });

  it('should set user when session exists on init', async () => {
    const user = { id: 'user-123', email: 'test@example.com' } as User;
    const session = { user, access_token: 'token' } as Session;
    mockSupabase.client.auth.getSession = async () => ({ data: { session }, error: null });

    const service = createService();
    await service.waitUntilReady();

    expect(service.isAuthenticated()).toBe(true);
    expect(service.user()?.id).toBe('user-123');
  });

  it('should sign in with email and password', async () => {
    const service = createService();
    let calledWith: { email: string; password: string } | null = null;
    mockSupabase.client.auth.signInWithPassword = async (credentials: { email: string; password: string }) => {
      calledWith = credentials;
      return { error: null };
    };

    await service.signInWithEmail('test@example.com', 'password');
    expect(calledWith).toEqual({ email: 'test@example.com', password: 'password' });
  });

  it('keeps the loaded profile when the initial session callback is delivered', async () => {
    const user={id:'owner-initial',email:'owner@example.com'} as User;
    const session={user,access_token:'token'} as Session;
    mockSupabase.client.auth.getSession=async()=>({data:{session},error:null});
    mockSupabase.client.from=(table:string)=>({select:()=>({eq:()=>({single:async()=>({
      data:table==='profiles'?{id:user.id,tenant_id:'agency',full_name:'Owner',email:user.email,role:'owner',active:true}:null,error:null
    })})})});
    const service=createService();await service.waitUntilReady();
    expect(service.isStaff()).toBe(true);
    onAuthStateChangeCallback?.('INITIAL_SESSION',session);
    expect(service.isStaff()).toBe(true);
    expect(service.profile()?.tenantId).toBe('agency');
  });

  it('should return error when sign in fails', async () => {
    const service = createService();
    mockSupabase.client.auth.signInWithPassword = async () => ({ error: new Error('Invalid credentials') });
    const result = await service.signInWithEmail('test@example.com', 'password');
    expect(result.error).toBe('Invalid credentials');
  });

  it('should create an owner session in demo mode', async () => {
    mockSupabase.configured = false;
    const service = createService();
    await service.waitUntilReady();

    const result = await service.signInWithEmail('demo@stores.cu', 'demo1234');

    expect(result.error).toBeUndefined();
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isStaff()).toBe(true);
    expect(service.profile()?.role).toBe('owner');
  });

  it('should reject incomplete demo credentials', async () => {
    mockSupabase.configured = false;
    const service = createService();
    await service.waitUntilReady();

    const result = await service.signInWithEmail('', '');

    expect(result.error).toBe('Ingresa correo y contrasena');
    expect(service.isAuthenticated()).toBe(false);
  });

  it('should sign in with OTP', async () => {
    const service = createService();
    let calledWith: { email: string } | null = null;
    mockSupabase.client.auth.signInWithOtp = async (credentials: { email: string }) => {
      calledWith = credentials;
      return { error: null };
    };

    await service.signInWithOtp('test@example.com');
    expect(calledWith).toEqual({ email: 'test@example.com' });
  });

  it('should sign out and clear profile', async () => {
    const service = createService();
    await service.signOut();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.profile()).toBeNull();
  });

  it('should load profile and detect non-superadmin', async () => {
    const user = { id: 'user-123' } as User;
    const session = { user, access_token: 'token' } as Session;
    mockSupabase.client.auth.getSession = async () => ({ data: { session }, error: null });

    mockSupabase.client.from = (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => {
            if (table === 'profiles') {
              return {
                data: {
                  id: 'user-123',
                  tenant_id: 'tenant-123',
                  full_name: 'Test User',
                  email: 'test@example.com',
                  role: 'owner',
                  active: true,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        }),
      }),
    });

    const service = createService();
    await service.waitUntilReady();
    await service.loadProfile();

    expect(service.profile()?.role).toBe('owner');
    expect(service.isSuperadmin()).toBe(false);
  });

  it('should detect superadmin', async () => {
    const user = { id: 'admin-123' } as User;
    const session = { user, access_token: 'token' } as Session;
    mockSupabase.client.auth.getSession = async () => ({ data: { session }, error: null });

    mockSupabase.client.from = (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => {
            if (table === 'superadmins') {
              return { data: { id: 'admin-123' }, error: null };
            }
            return { data: null, error: null };
          },
        }),
      }),
    });

    const service = createService();
    await service.waitUntilReady();
    await service.loadProfile();

    expect(service.isSuperadmin()).toBe(true);
  });

  it('should clear profile on auth state change to null', async () => {
    const user = { id: 'user-123' } as User;
    const session = { user, access_token: 'token' } as Session;
    mockSupabase.client.auth.getSession = async () => ({ data: { session }, error: null });

    mockSupabase.client.from = (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => {
            if (table === 'profiles') {
              return {
                data: { id: 'user-123', tenant_id: 't1', full_name: 'Test', email: 'test@example.com', role: 'owner', active: true },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        }),
      }),
    });

    const service = createService();
    await service.waitUntilReady();
    await service.loadProfile();

    expect(service.profile()).not.toBeNull();

    if (onAuthStateChangeCallback) {
      onAuthStateChangeCallback('SIGNED_OUT', null);
    }

    expect(service.user()).toBeNull();
    expect(service.profile()).toBeNull();
  });
});
