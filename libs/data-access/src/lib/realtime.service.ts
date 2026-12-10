import { Injectable, inject } from '@angular/core';
import { signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { Order } from '@stores/domain';
import { SupabaseClientService } from './supabase.client';
import { mapOrderRow } from './order.mapper';
import { RUNTIME_CONFIG } from './app-config';

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly supabase = inject(SupabaseClientService);
  private readonly config = inject(RUNTIME_CONFIG);
  private channel: RealtimeChannel | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private polling = false;

  private readonly _orders = signal<Order[]>([]);
  private readonly _lastEvent = signal<{ type: string; order: Order | null } | null>(null);

  readonly orders = this._orders.asReadonly();
  readonly lastEvent = this._lastEvent.asReadonly();

  subscribeToOrders(tenantId: string, callback?: (event: string, order: Order) => void): void {
    if (!this.supabase.configured) {
      return;
    }

    this.unsubscribe();

    if (this.config.selfHosted) {
      const refresh = async () => {
        if (this.polling) return;
        this.polling = true;
        try {
          const {data,error} = await this.supabase.client.from('orders').select('*, order_items(*)').eq('tenant_id',tenantId).order('placed_at',{ascending:false}).limit(1000);
          if (error || !data) return;
          const before = new Map(this._orders().map(order => [order.id,order]));
          const orders = data.map(row => mapOrderRow(row as unknown as Record<string,unknown>));
          this._orders.set(orders);
          for (const order of orders) {
            if (JSON.stringify(before.get(order.id)) !== JSON.stringify(order)) callback?.(before.has(order.id)?'UPDATE':'INSERT',order);
          }
        } finally { this.polling = false; }
      };
      void refresh();
      this.poll = setInterval(() => { if (!document.hidden) void refresh(); },10000);
      return;
    }

    this.channel = this.supabase.client
      .channel('orders-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          const order = mapOrderRow(payload.new as Record<string, unknown>);

          if (payload.eventType === 'INSERT') {
            this._orders.update((orders) => [order, ...orders]);
          } else if (payload.eventType === 'UPDATE') {
            this._orders.update((orders) =>
              orders.map((o) => (o.id === order.id ? order : o))
            );
          } else if (payload.eventType === 'DELETE') {
            this._orders.update((orders) => orders.filter((o) => o.id !== (payload.old as any)?.id));
          }

          this._lastEvent.set({ type: payload.eventType, order });
          callback?.(payload.eventType, order);
        }
      )
      .subscribe();
  }

  setOrders(orders: Order[]): void {
    this._orders.set(orders);
  }

  unsubscribe(): void {
    if (this.poll) { clearInterval(this.poll); this.poll = null; }
    if (this.channel) {
      this.supabase.client.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
