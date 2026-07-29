-- Add tip support to orders
alter table public.orders add column tip_amount numeric(12,2) not null default 0 check (tip_amount >= 0);

-- Drop generated total so we can recreate it including tip and discount
alter table public.orders drop column total;

-- Recreate total including subtotal + delivery_fee + tip_amount - discount
alter table public.orders add column total numeric(12,2) generated always as (subtotal + delivery_fee + tip_amount - coalesce(discount, 0)) stored;
