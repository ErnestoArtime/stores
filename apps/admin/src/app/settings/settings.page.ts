import { CommonModule } from '@angular/common';
import { Component, inject, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CatalogFacade, AuthService, SupabaseClientService, ToastService } from '@stores/data-access';
import { AdminShellComponent, PageHeaderComponent } from '@stores/shared/shell';
import { StaffProfile } from '@stores/domain';

@Component({
  selector:'admin-settings', standalone:true,
  imports:[CommonModule,FormsModule,AdminShellComponent,PageHeaderComponent],
  template:`
    <stores-admin-shell [tenant]="facade.tenant()">
      <stores-page-header section="Configuracion" title="Tu agencia" [hasActions]="true">
        <div actions><button (click)="signOut()">Cerrar sesion</button></div>
      </stores-page-header>
      <p class="error" *ngIf="error()" role="alert">{{ error() }}</p>
      <section class="grid">
        <article class="panel">
          <h2>Negocio y marca</h2>
          <p>Personaliza el nombre, la imagen y los canales de contacto de tu tienda.</p>
          <label>Nombre comercial<input [(ngModel)]="form.name" maxlength="120" /></label>
          <label>Razon social<input [(ngModel)]="form.legalName" maxlength="200" /></label>
          <label>Telefono<input [(ngModel)]="form.phone" type="tel" /></label>
          <label>WhatsApp<input [(ngModel)]="form.whatsapp" type="tel" placeholder="+5355551234" /></label>
          <div class="row">
            <label>Color principal<input [(ngModel)]="form.primary" type="color" /></label>
            <label>Color secundario<input [(ngModel)]="form.accent" type="color" /></label>
          </div>
          <label>URL del logo<input [(ngModel)]="form.logo" type="url" /></label>
          <label>URL de portada<input [(ngModel)]="form.hero" type="url" /></label>
          <label>Horarios de entrega (uno por linea)<textarea [(ngModel)]="form.windows" rows="3"></textarea></label>
          <div class="row"><label class="check"><input type="checkbox" [(ngModel)]="form.cash" /> Efectivo</label><label class="check"><input type="checkbox" [(ngModel)]="form.transfer" /> Transferencia</label><label class="check"><input type="checkbox" [(ngModel)]="form.pos" /> POS</label></div>
          <button class="primary" (click)="save()" [disabled]="saving() || !auth.hasRole('owner')">{{ saving() ? 'Guardando…' : 'Guardar configuracion' }}</button>
          <p>Identificador de la tienda: <strong>{{ facade.tenant().slug }}</strong></p>
        </article>
        <article class="panel">
          <h2>Plan y capacidad</h2>
          <p><strong>{{ facade.tenant().plan | titlecase }}</strong> · {{ facade.tenant().billing.status }}</p>
          <p *ngIf="facade.tenant().billing.currentPeriodEnd">Fin del periodo: {{ facade.tenant().billing.currentPeriodEnd | date:'mediumDate' }}</p>
          <dl>
            <dt>Productos</dt><dd>{{ facade.products().length }} / {{ facade.limits().maxProducts }}</dd>
            <dt>Sucursales</dt><dd>{{ facade.stores().length }} / {{ facade.limits().maxStores }}</dd>
            <dt>Pedidos al mes</dt><dd>{{ facade.limits().maxOrdersPerMonth }}</dd>
            <dt>Miembros del equipo</dt><dd>{{ staff().length }} / {{ facade.limits().maxStaff }}</dd>
          </dl>
          <p>Solicita a la plataforma una ampliacion de plan o modulos adicionales.</p>
          <h2>Seguridad de la cuenta</h2>
          <label>Nueva contrasena<input type="password" [(ngModel)]="password" minlength="10" autocomplete="new-password" /></label>
          <button (click)="changePassword()" [disabled]="password.length < 10 || saving()">Cambiar contrasena</button>
        </article>
      </section>
      <section class="panel" *ngIf="auth.hasRole('owner','manager')">
        <h2>Equipo y permisos</h2>
        <div class="member" *ngFor="let member of staff()">
          <div><strong>{{ member.fullName }}</strong><small>{{ member.email }} · {{ member.role }}</small></div>
          <span>{{ member.active ? 'Activo' : 'Inactivo' }}</span>
          <button *ngIf="auth.hasRole('owner') && member.id !== auth.user()?.id && member.role !== 'owner'" (click)="toggleStaff(member)">{{ member.active ? 'Desactivar' : 'Activar' }}</button>
        </div>
        <div *ngIf="auth.hasRole('owner')" class="invite">
          <h3>Agregar miembro</h3>
          <div class="row"><label>Nombre<input [(ngModel)]="newMember.fullName" /></label><label>Correo<input [(ngModel)]="newMember.email" type="email" /></label>
            <label>Rol<select [(ngModel)]="newMember.role"><option value="manager">Gerente</option><option value="catalog">Catalogo</option><option value="dispatch">Despacho</option><option value="viewer">Consulta</option></select></label></div>
          <button (click)="addStaff()" [disabled]="saving() || !newMember.email || !newMember.fullName">Crear acceso</button>
          <div class="credentials" *ngIf="temporaryAccess()" role="status"><p>{{ temporaryAccess() }}</p><button (click)="temporaryAccess.set('')">Ocultar</button></div>
        </div>
      </section>
    </stores-admin-shell>`,
  styles:[`
    :host{display:block;background:#f3f4f6;min-height:100vh;color:#111827}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.panel{padding:22px;background:white;border:1px solid #e5e7eb;border-radius:8px;min-width:0}h2{margin:0 0 12px;font-size:1.25rem}h2:not(:first-child){margin-top:28px}p{color:#4b5563;line-height:1.5}label{display:grid;gap:6px;margin-bottom:14px;font-size:.85rem;font-weight:600}input,textarea,select{box-sizing:border-box;width:100%;min-width:0;padding:10px;border:1px solid #d1d5db;border-radius:6px;background:white;color:inherit;font:inherit}input[type=color]{height:42px}button{padding:10px 14px;border:1px solid #d1d5db;border-radius:6px;background:white;color:#111827;font-weight:700;cursor:pointer;white-space:nowrap}button.primary{background:#0f766e;color:white;border-color:#0f766e}button:disabled{opacity:.5;cursor:not-allowed}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #5eead4;outline-offset:2px}.row{display:flex;gap:12px;flex-wrap:wrap}.row>label{flex:1;min-width:120px}.check{display:flex;align-items:center}.check input{width:auto}.member{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:14px 0;border-bottom:1px solid #e5e7eb}.member>div{flex:1;min-width:0}.member small{display:block;overflow-wrap:anywhere;color:#6b7280}.invite{margin-top:22px}.error{padding:12px;background:#fef2f2;color:#991b1b}.credentials{padding:14px;background:#f0fdfa;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px}dd{margin:0;font-variant-numeric:tabular-nums}@media(max-width:800px){.grid{grid-template-columns:minmax(0,1fr)}}
  `]
})
export class SettingsPage implements OnInit {
  readonly facade=inject(CatalogFacade); readonly auth=inject(AuthService);
  private readonly supabase=inject(SupabaseClientService); private readonly toast=inject(ToastService); private readonly router=inject(Router);
  readonly saving=signal(false); readonly error=signal(''); readonly staff=signal<StaffProfile[]>([]); readonly temporaryAccess=signal('');
  password='';newMember={fullName:'',email:'',role:'viewer'};
  form={name:'',legalName:'',phone:'',whatsapp:'',primary:'#0f766e',accent:'#f59e0b',logo:'',hero:'',windows:'',cash:true,transfer:true,pos:false};
  async ngOnInit():Promise<void>{
    const t=this.facade.tenant();
    this.form={name:t.name,legalName:t.legalName,phone:t.supportPhone,whatsapp:t.supportWhatsapp,primary:t.branding.primaryColor,accent:t.branding.accentColor,logo:t.branding.logoUrl||'',hero:t.branding.heroImageUrl,windows:t.settings.deliveryWindowOptions.join('\n'),cash:t.settings.paymentMethods.includes('cash'),transfer:t.settings.paymentMethods.includes('transfer'),pos:t.settings.paymentMethods.includes('pos')};
    await this.loadStaff();
  }
  private async loadStaff():Promise<void>{
    const {data,error}=await this.supabase.client.from('profiles').select('*').eq('tenant_id',this.facade.tenant().id).order('full_name');
    if(error){this.error.set(error.message);return;}
    this.staff.set((data||[]).map(p=>({id:p.id,tenantId:p.tenant_id,fullName:p.full_name,email:p.email,role:p.role,active:p.active})));
  }
  async save():Promise<void>{
    this.error.set('');if(!this.form.name.trim()||!this.form.legalName.trim()){this.error.set('Completa nombre y razon social.');return;}
    const methods=[...(this.form.cash?['cash']:[]),...(this.form.transfer?['transfer']:[]),...(this.form.pos?['pos']:[])];
    if(!methods.length){this.error.set('Activa al menos un metodo de pago.');return;}
    this.saving.set(true);
    try{
      const current=await this.supabase.client.from('tenants').select('settings').eq('id',this.facade.tenant().id).single();
      if(current.error) throw current.error;
      const settings={...(current.data.settings as Record<string,unknown>),payment_methods:methods,delivery_window_options:this.form.windows.split('\n').map(s=>s.trim()).filter(Boolean)};
      const {error}=await this.supabase.client.from('tenants').update({name:this.form.name.trim(),legal_name:this.form.legalName.trim(),support_phone:this.form.phone,support_whatsapp:this.form.whatsapp,primary_color:this.form.primary,accent_color:this.form.accent,logo_url:this.form.logo,hero_image_url:this.form.hero,settings:settings as never}).eq('id',this.facade.tenant().id);
      if(error) throw error;
      await this.facade.loadTenantBySlug();this.toast.success('Configuracion guardada');
    }catch(e){this.error.set(e instanceof Error?e.message:'No se pudo guardar');}finally{this.saving.set(false);}
  }
  async changePassword():Promise<void>{this.saving.set(true);try{const r=await this.auth.changePassword(this.password);if(r.error)this.error.set(r.error);else{this.password='';this.toast.success('Contrasena actualizada');}}finally{this.saving.set(false);}}
  async toggleStaff(member:StaffProfile):Promise<void>{const {error}=await this.supabase.client.from('profiles').update({active:!member.active}).eq('id',member.id);if(error)this.error.set(error.message);else await this.loadStaff();}
  async addStaff():Promise<void>{
    this.saving.set(true);this.error.set('');
    try{const {data,error}=await this.supabase.client.functions.invoke('manage-staff',{body:this.newMember});if(error){const detail=await error.context?.json?.().catch(()=>null);throw new Error(detail?.error||error.message);}this.temporaryAccess.set(`${data.email} · Contrasena temporal: ${data.password}. Compartela de forma privada y solicita que la cambie al entrar.`);this.newMember={fullName:'',email:'',role:'viewer'};await this.loadStaff();}
    catch(e){this.error.set(e instanceof Error?e.message:'No se pudo crear el acceso');}finally{this.saving.set(false);}
  }
  async signOut():Promise<void>{await this.auth.signOut();await this.router.navigate(['/login']);}
}
