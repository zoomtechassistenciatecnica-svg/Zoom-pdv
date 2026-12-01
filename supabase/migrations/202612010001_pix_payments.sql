create table if not exists public.pix_payments (
  id text primary key,
  sale_id text not null unique,
  sale_number integer,
  mp_payment_id text unique,
  mp_external_reference text not null,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'cancelled', 'expired', 'rejected', 'refunded', 'finalized')),
  qr_code text,
  qr_code_base64 text,
  ticket_url text,
  sale_payload jsonb not null,
  mp_status_detail text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  approved_at timestamptz,
  finalized_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists pix_payments_status_created_idx
  on public.pix_payments (status, created_at desc);

create index if not exists pix_payments_mp_payment_id_idx
  on public.pix_payments (mp_payment_id)
  where mp_payment_id is not null;

alter table public.pix_payments enable row level security;
revoke all on table public.pix_payments from public, anon, authenticated;

create or replace function public.finalize_pix_sale(p_payment_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment record;
  store record;
  store_data jsonb;
  products jsonb;
  sales jsonb;
  payload_items jsonb;
  payload_item jsonb;
  product jsonb;
  product_index integer;
  product_stock integer;
  item_quantity integer;
  item_product_id text;
  sale_number integer;
  existing_sale jsonb;
  sale jsonb;
  next_sale_number integer;
  maximum_sale_number integer;
  product_found boolean;
begin
  if p_payment_id is null or btrim(p_payment_id) = '' then
    raise exception 'Payment id is required';
  end if;

  select *
  into payment
  from public.pix_payments
  where id = p_payment_id
  for update;

  if payment.id is null then
    raise exception 'PIX payment not found';
  end if;

  if payment.status = 'finalized' then
    return jsonb_build_object(
      'success', true,
      'already_finalized', true,
      'sale_id', payment.sale_id,
      'sale_number', payment.sale_number
    );
  end if;

  if payment.status <> 'approved' then
    raise exception 'PIX payment is not approved';
  end if;

  select *
  into store
  from public.pdv_data
  where id = 'main-store'
  for update;

  if store.id is null then
    raise exception 'PDV store data not found';
  end if;

  store_data := store.data;
  products := coalesce(store_data->'products', '[]'::jsonb);
  sales := coalesce(store_data->'sales', '[]'::jsonb);
  payload_items := coalesce(payment.sale_payload->'items', '[]'::jsonb);

  for payload_item in select * from jsonb_array_elements(payload_items)
  loop
    item_product_id := payload_item->>'productId';
    item_quantity := (payload_item->>'quantity')::integer;
    if item_product_id is null or item_quantity is null or item_quantity < 1 then
      raise exception 'Invalid sale item';
    end if;

    product_index := null;
    product_found := false;
    for product_index in 0..greatest(0, jsonb_array_length(products) - 1)
    loop
      product := products->product_index;
      if product->>'id' = item_product_id then
        product_found := true;
        exit;
      end if;
    end loop;

    if not product_found then
      raise exception 'Product no longer exists';
    end if;
    if product->>'kind' = 'service' then
      continue;
    end if;

    product_stock := (product->>'stock')::integer;
    if product_stock is null or product_stock < item_quantity then
      raise exception 'Insufficient stock';
    end if;

    product := jsonb_set(product, '{stock}', to_jsonb(product_stock - item_quantity), true);
    products := jsonb_set(products, array[product_index::text], product, true);
  end loop;

  select coalesce(max((value->>'number')::integer), 0)
  into maximum_sale_number
  from jsonb_array_elements(sales) as value;
  next_sale_number := greatest(
    coalesce((store_data->>'nextSaleNumber')::integer, 1),
    maximum_sale_number + 1
  );
  sale_number := coalesce(payment.sale_number, next_sale_number);

  existing_sale := null;
  select value
  into existing_sale
  from jsonb_array_elements(sales) as value
  where value->>'id' = payment.sale_id;

  if existing_sale is null then
    sale := jsonb_set(
      payment.sale_payload,
      '{status}',
      '"Concluída"'::jsonb,
      true
    );
    sale := jsonb_set(sale, '{number}', to_jsonb(sale_number), true);
    sale := jsonb_set(sale, '{paymentStatus}', '"approved"'::jsonb, true);
    sale := jsonb_set(sale, '{mpPaymentId}', to_jsonb(p_payment_id), true);
    sale := jsonb_set(sale, '{date}', to_jsonb(now()), true);
    sales := jsonb_build_array(sale) || sales;
  end if;

  store_data := jsonb_set(store_data, '{products}', products, true);
  store_data := jsonb_set(store_data, '{sales}', sales, true);
  store_data := jsonb_set(store_data, '{nextSaleNumber}', to_jsonb(next_sale_number + 1), true);

  update public.pdv_data
  set data = store_data,
      version = store.version + 1,
      updated_at = now()
  where id = 'main-store';

  update public.pix_payments
  set status = 'finalized',
      sale_number = sale_number,
      finalized_at = coalesce(finalized_at, now()),
      updated_at = now()
  where id = p_payment_id;

  return jsonb_build_object(
    'success', true,
    'already_finalized', false,
    'sale_id', payment.sale_id,
    'sale_number', sale_number
  );
end;
$$;

revoke all on function public.finalize_pix_sale(text) from public, anon, authenticated;
grant execute on function public.finalize_pix_sale(text) to service_role;
