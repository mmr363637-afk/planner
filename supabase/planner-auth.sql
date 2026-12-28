-- =====================================================================
-- ورود با شماره تلفن + پنل مدیریت + کد تخفیف + آمار رتبه‌بندی
-- «برنامه‌ریز مطالعه» — اجرا AFTER setup.sql و safe-sync.sql
-- (Dashboard → SQL Editor → New query → Run). Idempotent: اجرای دوباره بی‌خطر است.
--
-- مدل ورود (بدون ایمیلِ نمایان و بدون OTP):
--   پشت صحنه برای هر شماره یک ایمیل مصنوعی ساخته می‌شود:
--     09123456789@phone.planner.app
--   رمز عبور را خودِ Supabase Auth هش و نگهداری می‌کند؛ هیچ رمزی در جدول‌های ما نیست.
--   نیازمند: Authentication → Email → «Confirm email» خاموش (autoconfirm روشن).
--
-- امنیت: این پروژه با سایت UMSA مشترک است؛ تریگر ساخت پروفایل فقط برای کاربرانی
-- ساخته می‌شود که ایمیلشان @phone.planner.app باشد یا phone_norm در متادیتا داشته
-- باشند — کاربران UMSA کاملاً دست‌نخورده می‌مانند.
--
-- اولین ادمین: بعد از ثبت‌نام با شماره‌ات در اپ، یک بار این را اجرا کن:
--   update public.profiles set role='admin' where phone_norm = '09xxxxxxxxx';
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- پروفایل کاربر (متصل به auth.users)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone_norm text,
  display_name text not null default 'کاربر برنامه‌ریز',
  role text not null default 'user' check (role in ('user', 'admin')),
  plan text not null default 'free' check (plan in ('free', 'premium')),
  premium_until timestamptz,
  banned_at timestamptz,
  ban_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_phone_norm_uidx
  on public.profiles (phone_norm) where phone_norm is not null;
create index if not exists profiles_created_at_idx on public.profiles (created_at desc);

alter table public.profiles enable row level security;

-- تابع تشخیص ادمین باید قبل از سیاست‌ها ساخته شود (policy به آن ارجاع می‌دهد).
-- ادمینِ بن‌شده ادمین نیست.
create or replace function public.is_planner_admin()
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid() and p.role = 'admin' and p.banned_at is null
  );
$$;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select to authenticated
  using (auth.uid() = user_id or public.is_planner_admin());

drop policy if exists "profiles_update_own_name" on public.profiles;
create policy "profiles_update_own_name"
  on public.profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.profiles from anon;
revoke insert, delete on public.profiles from authenticated;
-- کاربر عادی فقط نام نمایشی خودش را می‌تواند عوض کند؛ role/ban/plan فقط با RPCهای ادمین سرور
grant select on public.profiles to authenticated;
grant update (display_name, updated_at) on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- آمار مطالعه‌ی روزانه (برای رتبه‌بندی آینده) — سرور فقط «بیشتر» را قبول می‌کند
-- ---------------------------------------------------------------------
create table if not exists public.daily_study_totals (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  seconds int not null default 0 check (seconds >= 0 and seconds <= 86400),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists daily_study_day_idx on public.daily_study_totals (day desc);

alter table public.daily_study_totals enable row level security;

drop policy if exists "daily_select_own_or_admin" on public.daily_study_totals;
create policy "daily_select_own_or_admin"
  on public.daily_study_totals for select to authenticated
  using (auth.uid() = user_id or public.is_planner_admin());

revoke all on public.daily_study_totals from anon;
revoke insert, update, delete on public.daily_study_totals from authenticated;
grant select on public.daily_study_totals to authenticated;

-- ---------------------------------------------------------------------
-- کدهای تخفیف و مصرف آن‌ها
-- ---------------------------------------------------------------------
create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_percent int not null check (discount_percent between 1 and 100),
  duration_days int not null default 30 check (duration_days between 1 and 3650),
  max_uses int check (max_uses is null or max_uses > 0),
  used_count int not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  note text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.discount_codes enable row level security;

drop policy if exists "discount_admin_all" on public.discount_codes;
create policy "discount_admin_all"
  on public.discount_codes for all to authenticated
  using (public.is_planner_admin())
  with check (public.is_planner_admin());

revoke all on public.discount_codes from anon;
grant select, insert, update, delete on public.discount_codes to authenticated;

create table if not exists public.discount_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.discount_codes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique (code_id, user_id)
);

alter table public.discount_redemptions enable row level security;

drop policy if exists "redemptions_select_own_or_admin" on public.discount_redemptions;
create policy "redemptions_select_own_or_admin"
  on public.discount_redemptions for select to authenticated
  using (auth.uid() = user_id or public.is_planner_admin());

revoke all on public.discount_redemptions from anon;
revoke insert, update, delete on public.discount_redemptions from authenticated;
grant select on public.discount_redemptions to authenticated;

-- ---------------------------------------------------------------------
-- توابع کمکی و RPCها (همه security definer با search_path خالی)
-- ---------------------------------------------------------------------

-- ساخت خودکار پروفایل هنگام ثبت‌نام تلفنی (فقط کاربران planner — UMSA دست‌نخورده)
create or replace function public.handle_planner_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone_norm', '')), '');
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  v_email text := lower(coalesce(new.email, ''));
begin
  if v_phone is null and v_email like '%@phone.planner.app' then
    v_phone := split_part(v_email, '@', 1);
  end if;
  if v_phone is null then
    return new; -- کاربرِ اپِ دیگری (مثل UMSA) — هیچ پروفایلی ساخته نمی‌شود
  end if;
  insert into public.profiles (user_id, phone_norm, display_name)
  values (new.id, v_phone, coalesce(v_name, 'کاربر برنامه‌ریز'))
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_planner on auth.users;
create trigger on_auth_user_created_planner
  after insert on auth.users
  for each row execute function public.handle_planner_new_user();

-- گزارش مجموع مطالعه‌ی یک روز — فقط مقدار بزرگ‌تر ذخیره می‌شود (ضدِ کم‌نمایی ساده)
create or replace function public.report_study_seconds(p_day date, p_seconds int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_stored int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_day is null or p_day < current_date - 366 or p_day > current_date + 1 then
    raise exception 'invalid_day';
  end if;
  if p_seconds is null or p_seconds < 0 or p_seconds > 86400 then
    raise exception 'invalid_seconds';
  end if;
  if exists (select 1 from public.profiles p where p.user_id = uid and p.banned_at is not null) then
    raise exception 'account_banned';
  end if;
  insert into public.daily_study_totals (user_id, day, seconds, updated_at)
  values (uid, p_day, p_seconds, now())
  on conflict (user_id, day) do update
    set seconds = greatest(public.daily_study_totals.seconds, excluded.seconds),
        updated_at = now()
  returning seconds into v_stored;
  return jsonb_build_object('day', p_day, 'seconds', v_stored);
end;
$$;

-- رتبه‌بندی مطالعه (نمای آینده در اپ): کاربران بن‌شده نمایش داده نمی‌شوند
create or replace function public.get_study_leaderboard(p_days int default 7, p_limit int default 10)
returns table (display_name text, total_seconds int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days int := least(greatest(coalesce(p_days, 7), 1), 90);
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 50);
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return query
    select coalesce(nullif(btrim(p.display_name), ''), 'کاربر برنامه‌ریز') as display_name,
           sum(d.seconds)::int as total_seconds
    from public.daily_study_totals d
    join public.profiles p on p.user_id = d.user_id
    where d.day >= current_date - (v_days - 1)
      and d.day <= current_date
      and p.banned_at is null
    group by p.user_id, p.display_name
    order by total_seconds desc
    limit v_limit;
end;
$$;

-- مصرف کد تخفیف: یک‌بار برای هر کاربر؛ مدت اشتراک به premium_until اضافه می‌شود
create or replace function public.redeem_discount_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.discount_codes%rowtype;
  v_profile public.profiles%rowtype;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_until timestamptz;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if v_code = '' then raise exception 'invalid_code'; end if;
  if exists (select 1 from public.profiles p where p.user_id = uid and p.banned_at is not null) then
    raise exception 'account_banned';
  end if;
  select * into v_row from public.discount_codes where code = v_code for update;
  if not found or not v_row.active then raise exception 'invalid_code'; end if;
  if v_row.expires_at is not null and v_row.expires_at < now() then raise exception 'code_expired'; end if;
  if v_row.max_uses is not null and v_row.used_count >= v_row.max_uses then raise exception 'code_exhausted'; end if;
  if exists (select 1 from public.discount_redemptions r where r.code_id = v_row.id and r.user_id = uid) then
    raise exception 'already_redeemed';
  end if;
  -- اگر پروفایل هنوز ساخته نشده بود (مثلاً کاربر قدیمی)، همین‌جا بساز
  insert into public.profiles (user_id, phone_norm, display_name)
  values (
    uid,
    case when v_email like '%@phone.planner.app' then split_part(v_email, '@', 1) else null end,
    'کاربر برنامه‌ریز'
  )
  on conflict (user_id) do nothing;
  select * into v_profile from public.profiles where user_id = uid for update;
  insert into public.discount_redemptions (code_id, user_id) values (v_row.id, uid);
  update public.discount_codes set used_count = used_count + 1 where id = v_row.id;
  v_until := greatest(coalesce(v_profile.premium_until, now()), now()) + make_interval(days => v_row.duration_days);
  update public.profiles
    set plan = 'premium', premium_until = v_until, updated_at = now()
    where user_id = uid;
  return jsonb_build_object(
    'code', v_row.code,
    'discount_percent', v_row.discount_percent,
    'duration_days', v_row.duration_days,
    'premium_until', v_until
  );
end;
$$;

-- پنل مدیریت: بن/آن‌بن (دلیل با null = آن‌بن) — ادمین نمی‌تواند خودش را بن کند
create or replace function public.admin_set_user_ban(p_user_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  if not public.is_planner_admin() then raise exception 'admin_only'; end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'cannot_ban_self'; end if;
  if p_reason is null or btrim(p_reason) = '' then
    update public.profiles set banned_at = null, ban_reason = null, updated_at = now()
      where user_id = p_user_id returning * into v_row;
  else
    update public.profiles
      set banned_at = coalesce(banned_at, now()), ban_reason = left(btrim(p_reason), 200), updated_at = now()
      where user_id = p_user_id returning * into v_row;
  end if;
  if not found then raise exception 'user_not_found'; end if;
  return jsonb_build_object('user_id', v_row.user_id, 'banned_at', v_row.banned_at, 'ban_reason', v_row.ban_reason);
end;
$$;

-- پنل مدیریت: تغییر نقش — خودت را نمی‌توانی تنزل بدهی و آخرین ادمین قفل نمی‌شود
create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  if not public.is_planner_admin() then raise exception 'admin_only'; end if;
  if p_role not in ('user', 'admin') then raise exception 'invalid_role'; end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'cannot_change_own_role'; end if;
  select * into v_row from public.profiles where user_id = p_user_id;
  if not found then raise exception 'user_not_found'; end if;
  if v_row.role = 'admin' and p_role = 'user'
     and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception 'last_admin';
  end if;
  update public.profiles set role = p_role, updated_at = now()
    where user_id = p_user_id returning * into v_row;
  return jsonb_build_object('user_id', v_row.user_id, 'role', v_row.role);
end;
$$;

-- ---------------------------------------------------------------------
-- نسخه‌ی تازه‌ی ذخیره‌ی امن وضعیت: همان CAS قبلی + چکِ بن حساب
-- (کاربر بن‌شده سینک ابری و امکانات پولی ندارد؛ داده‌ی محلی‌اش دست نمی‌خورد)
-- ---------------------------------------------------------------------
create or replace function public.save_planner_state(p_expected_revision bigint, p_state jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  previous public.user_states%rowtype;
  new_revision bigint;
  stamp timestamptz := clock_timestamp();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.profiles p where p.user_id = uid and p.banned_at is not null) then
    raise exception 'account_banned';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then raise exception 'invalid_revision'; end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object'
     or jsonb_typeof(p_state -> 'subjects') is distinct from 'array'
     or jsonb_typeof(p_state -> 'topics') is distinct from 'array'
     or octet_length(p_state::text) > 12000000 then
    raise exception 'invalid_state';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into previous from public.user_states where user_id = uid for update;
  if coalesce(previous.revision, 0) <> p_expected_revision then
    raise exception using errcode = 'P0001', message = 'planner_conflict';
  end if;
  new_revision := coalesce(previous.revision, 0) + 1;
  if previous.user_id is not null then
    insert into public.user_state_versions (user_id, revision, state, saved_at)
    values (uid, previous.revision, previous.state, previous.updated_at)
    on conflict do nothing;
  end if;
  insert into public.user_states (user_id, state, updated_at, revision)
    values (uid, p_state, stamp, new_revision)
    on conflict (user_id) do update
      set state = excluded.state, updated_at = excluded.updated_at, revision = excluded.revision;
  delete from public.user_state_versions
    where user_id = uid and revision not in
      (select revision from public.user_state_versions where user_id = uid order by revision desc limit 8);
  return jsonb_build_object('revision', new_revision, 'updated_at', stamp);
end;
$$;
revoke all on function public.save_planner_state(bigint, jsonb) from public, anon;
grant execute on function public.save_planner_state(bigint, jsonb) to authenticated;

revoke all on function public.is_planner_admin() from public, anon;
grant execute on function public.is_planner_admin() to authenticated;
revoke all on function public.report_study_seconds(date, int) from public, anon;
grant execute on function public.report_study_seconds(date, int) to authenticated;
revoke all on function public.get_study_leaderboard(int, int) from public, anon;
grant execute on function public.get_study_leaderboard(int, int) to authenticated;
revoke all on function public.redeem_discount_code(text) from public, anon;
grant execute on function public.redeem_discount_code(text) to authenticated;
revoke all on function public.admin_set_user_ban(uuid, text) from public, anon;
grant execute on function public.admin_set_user_ban(uuid, text) to authenticated;
revoke all on function public.admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
revoke all on function public.handle_planner_new_user() from public, anon, authenticated;

commit;

-- =====================================================================
-- افزوده‌ی ۱٫۳۲: مجموع مطالعه به‌ازای هر مبحث (topic_key = شناسه‌ی مبحث در اپ)
-- اپ هنگام پشتیبان‌گیری روی حساب، جمع ثانیه‌های هر مبحث را با RPC زیر گزارش می‌کند
-- (سرور فقط مقدار بزرگ‌تر را نگه می‌دارد) تا در آینده — مثلاً «جراحی چقدر خوانده شده» —
-- سمت سرور/پنل مدیریت قابل مشاهده باشد. عنوان مبحث در خودِ اپ از روی شناسه پیدا می‌شود.
-- =====================================================================
begin;

create table if not exists public.topic_study_totals (
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_key text not null check (char_length(topic_key) between 1 and 128),
  seconds int not null default 0 check (seconds >= 0 and seconds <= 31536000),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_key)
);

alter table public.topic_study_totals enable row level security;

drop policy if exists "topic_totals_select_own_or_admin" on public.topic_study_totals;
create policy "topic_totals_select_own_or_admin"
  on public.topic_study_totals for select to authenticated
  using (auth.uid() = user_id or public.is_planner_admin());

revoke all on public.topic_study_totals from anon;
revoke insert, update, delete on public.topic_study_totals from authenticated;
grant select on public.topic_study_totals to authenticated;

create or replace function public.report_topic_seconds(p_topic_key text, p_seconds int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_stored int;
  v_key text := btrim(coalesce(p_topic_key, ''));
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if v_key !~ '^[A-Za-z0-9:_-]{1,128}$' then raise exception 'invalid_topic_key'; end if;
  if p_seconds is null or p_seconds < 0 or p_seconds > 31536000 then raise exception 'invalid_seconds'; end if;
  if exists (select 1 from public.profiles p where p.user_id = uid and p.banned_at is not null) then
    raise exception 'account_banned';
  end if;
  insert into public.topic_study_totals (user_id, topic_key, seconds, updated_at)
  values (uid, v_key, p_seconds, now())
  on conflict (user_id, topic_key) do update
    set seconds = greatest(public.topic_study_totals.seconds, excluded.seconds),
        updated_at = now()
  returning seconds into v_stored;
  return jsonb_build_object('topic_key', v_key, 'seconds', v_stored);
end;
$$;
revoke all on function public.report_topic_seconds(text, int) from public, anon;
grant execute on function public.report_topic_seconds(text, int) to authenticated;

commit;
