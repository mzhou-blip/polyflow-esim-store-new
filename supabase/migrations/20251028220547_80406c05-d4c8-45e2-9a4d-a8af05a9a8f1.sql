-- Phase 1: Database Schema Setup

-- 1. Create role enum
create type public.app_role as enum ('admin', 'user');

-- 2. Create user_roles table (SEPARATE from profiles for security)
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null default 'user',
  created_at timestamp with time zone default now(),
  unique (user_id, role)
);

alter table public.user_roles enable row level security;

-- Security definer function to check roles (prevents recursive RLS)
create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = _user_id
      and role = _role
  )
$$;

-- RLS policies for user_roles
create policy "Users can view own roles"
  on public.user_roles for select
  using (auth.uid() = user_id);

create policy "Admins can view all roles"
  on public.user_roles for select
  using (public.has_role(auth.uid(), 'admin'));

-- 3. Create profiles table
create table public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  email text not null,
  full_name text,
  phone text,
  
  -- Marketing preferences
  promo_emails_enabled boolean default true,
  product_updates_enabled boolean default true,
  
  -- Timestamps
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

alter table public.profiles enable row level security;

-- RLS policies for profiles
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.has_role(auth.uid(), 'admin'));

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer 
set search_path = public
as $$
begin
  -- Create profile
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', '')
  );
  
  -- Assign default 'user' role
  insert into public.user_roles (user_id, role)
  values (new.id, 'user');
  
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Update timestamp trigger
create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger update_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.update_updated_at();

-- 4. Create cart_items table
create table public.cart_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  
  -- Shopify product data
  shopify_product_id text not null,
  shopify_variant_id text not null,
  product_title text not null,
  variant_title text,
  price_amount decimal(10,2) not null,
  price_currency text default 'USD',
  quantity integer default 1 check (quantity > 0),
  
  -- Full product data for reference
  product_data jsonb not null,
  
  -- Timestamps
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  
  -- Ensure no duplicate variants per user
  unique(user_id, shopify_variant_id)
);

alter table public.cart_items enable row level security;

-- RLS policies for cart_items
create policy "Users can manage own cart"
  on public.cart_items for all
  using (auth.uid() = user_id);

-- Update timestamp trigger
create trigger update_cart_items_updated_at
  before update on public.cart_items
  for each row execute procedure public.update_updated_at();

-- 5. Create order status enum
create type public.order_status as enum (
  'pending',
  'processing',
  'completed',
  'failed',
  'refunded'
);

-- 6. Create orders table
create table public.orders (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  
  -- Shopify order data
  shopify_order_id text unique,
  shopify_order_number text,
  shopify_checkout_id text,
  
  -- Customer info (snapshot at time of order)
  customer_email text not null,
  customer_name text,
  
  -- Order details
  total_amount decimal(10,2) not null,
  currency text default 'USD',
  status order_status default 'pending',
  
  -- Line items (stored as JSON for flexibility)
  items jsonb not null,
  
  -- eSIM specific data
  esim_activation_codes jsonb, -- Array of codes for multiple eSIMs
  esim_qr_codes jsonb, -- Array of QR code data URLs
  
  -- Tracking
  tracking_number text,
  fulfillment_status text,
  
  -- Timestamps
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  completed_at timestamp with time zone
);

create index orders_user_id_idx on public.orders(user_id);
create index orders_status_idx on public.orders(status);
create index orders_created_at_idx on public.orders(created_at desc);

alter table public.orders enable row level security;

-- RLS policies for orders
create policy "Users can view own orders"
  on public.orders for select
  using (auth.uid() = user_id);

create policy "Admins can view all orders"
  on public.orders for select
  using (public.has_role(auth.uid(), 'admin'));

create policy "Admins can update orders"
  on public.orders for update
  using (public.has_role(auth.uid(), 'admin'));

-- Update timestamp trigger
create trigger update_orders_updated_at
  before update on public.orders
  for each row execute procedure public.update_updated_at();