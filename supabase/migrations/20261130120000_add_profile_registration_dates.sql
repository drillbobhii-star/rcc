-- Preserve the original account registration date for community ordering.
-- The RCC creator remains pinned first by the public directory query.
alter table public.profiles
  add column if not exists created_at timestamptz not null default now();

update public.profiles p
set created_at = u.created_at
from auth.users u
where u.id = p.user_id
  and u.created_at is not null;

create index if not exists profiles_community_order_idx
  on public.profiles (is_creator desc, created_at desc, display_name, user_id);

create or replace view public.rcc_public_profiles
with (security_invoker = true)
as
select
  user_id,
  display_name,
  avatar_url,
  bio,
  case when show_roblox then roblox_username else null end as roblox_username,
  case when show_roblox then roblox_id else null end as roblox_id,
  show_roblox,
  banner_url,
  is_creator,
  created_at
from public.profiles;

grant select on public.rcc_public_profiles to anon, authenticated;
notify pgrst, 'reload schema';
