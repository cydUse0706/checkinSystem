-- ============================================================
-- 打卡系统 · Supabase 数据库结构
-- 依据：docs/PRD.md 第 6 节、docs/TechStack.md
-- 使用方式：Supabase 控制台 → SQL Editor → 整段执行（新项目一次执行）
-- 包含：表结构、约束、业务规则触发器、行级权限（RLS）
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 0. 公共函数
-- ------------------------------------------------------------

-- 自动维护 updated_at
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 1. 用户资料（认证由 Supabase Auth 托管，本表只存业务资料）
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null,
  timezone    text not null default 'Asia/Shanghai',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_username_check check (char_length(btrim(username)) between 1 and 20)
);

comment on table public.profiles is '用户业务资料，主键与 auth.users.id 一致';
comment on column public.profiles.username is '看板展示用户名，MVP 阶段不做全局唯一校验';
comment on column public.profiles.timezone is '判定自然日所用时区，默认 Asia/Shanghai';

-- 用户所在时区（默认 Asia/Shanghai）的“今天”
create or replace function public.user_today(p_user_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone coalesce(
    (select timezone from public.profiles where id = p_user_id),
    'Asia/Shanghai'
  ))::date;
$$;

-- 注册成功后自动创建资料行
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        '用户'
      ),
      20
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 2. 标签（软删除；“全部标签”“未分类”为系统固定项，不落库）
-- ------------------------------------------------------------
create table if not exists public.tags (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint tags_name_check check (char_length(btrim(name)) between 1 and 10),
  constraint tags_reserved_name_check check (btrim(name) not in ('全部标签', '未分类'))
);

comment on table public.tags is '用户自定义标签，最多 5 个；软删除后可释放名额';
comment on column public.tags.deleted_at is '软删除标记，非空即已删除';

-- 同一用户下标签名不可重名（忽略大小写与首尾空格，已删除不占用）
create unique index if not exists tags_user_name_unique
  on public.tags (user_id, lower(btrim(name)))
  where deleted_at is null;

-- 标签数量上限：5 个
create or replace function public.enforce_tag_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  select count(*) into v_used
  from public.tags
  where user_id = new.user_id
    and deleted_at is null
    and id <> new.id;

  if v_used >= 5 then
    raise exception '每个用户最多创建 5 个标签';
  end if;

  return new;
end;
$$;

drop trigger if exists tags_enforce_limits on public.tags;
create trigger tags_enforce_limits
before insert or update of deleted_at on public.tags
for each row execute function public.enforce_tag_limits();

drop trigger if exists tags_touch_updated_at on public.tags;
create trigger tags_touch_updated_at
before update on public.tags
for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 3. 习惯（隐藏与删除均为软删除）
-- ------------------------------------------------------------
create table if not exists public.habits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  tag_id       uuid references public.tags (id) on delete set null,
  name         text not null,
  target_count integer not null default 1,
  is_hidden    boolean not null default false,
  hidden_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  constraint habits_name_check check (char_length(btrim(name)) between 1 and 30),
  constraint habits_target_count_check check (target_count between 1 and 99)
);

comment on table public.habits is '习惯；隐藏仅改 is_hidden，删除写 deleted_at，均保留打卡记录';
comment on column public.habits.target_count is '每日目标次数 N，当日打卡达到 N 次才算完成日';
comment on column public.habits.tag_id is '所属标签，空即归入“未分类”';

-- 同一用户下存续中的习惯不可重名（已删除不占用）
create unique index if not exists habits_user_name_unique
  on public.habits (user_id, lower(btrim(name)))
  where deleted_at is null;

create index if not exists habits_user_active_idx
  on public.habits (user_id, created_at)
  where deleted_at is null;

create index if not exists habits_tag_idx on public.habits (tag_id);

-- 数量上限：未隐藏 10 个、已隐藏 20 个；同时维护 hidden_at
create or replace function public.enforce_habit_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer;
  v_used  integer;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if new.is_hidden then
    if tg_op = 'INSERT' or not old.is_hidden then
      new.hidden_at := now();
    else
      new.hidden_at := coalesce(old.hidden_at, now());
    end if;
    v_limit := 20;
  else
    new.hidden_at := null;
    v_limit := 10;
  end if;

  select count(*) into v_used
  from public.habits
  where user_id = new.user_id
    and deleted_at is null
    and is_hidden = new.is_hidden
    and id <> new.id;

  if v_used >= v_limit then
    if new.is_hidden then
      raise exception '已隐藏的习惯最多 20 个';
    else
      raise exception '未隐藏的习惯最多 10 个';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists habits_enforce_limits on public.habits;
create trigger habits_enforce_limits
before insert or update of is_hidden, deleted_at on public.habits
for each row execute function public.enforce_habit_limits();

-- 标签必须属于同一用户且未被删除
create or replace function public.check_habit_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if new.tag_id is null then
    return new;
  end if;

  select user_id into v_owner
  from public.tags
  where id = new.tag_id
    and deleted_at is null;

  if v_owner is null or v_owner <> new.user_id then
    raise exception '标签不存在或不属于当前用户';
  end if;

  return new;
end;
$$;

drop trigger if exists habits_check_tag on public.habits;
create trigger habits_check_tag
before insert or update of tag_id, user_id on public.habits
for each row execute function public.check_habit_tag();

drop trigger if exists habits_touch_updated_at on public.habits;
create trigger habits_touch_updated_at
before update on public.habits
for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 4. 打卡记录
-- ------------------------------------------------------------
create table if not exists public.check_ins (
  id         uuid primary key default gen_random_uuid(),
  habit_id   uuid not null references public.habits (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  check_date date not null,
  checked_at timestamptz not null default now(),
  kind       text not null default 'check',
  note       text,
  constraint check_ins_kind_check check (kind in ('check', 'makeup'))
);

comment on table public.check_ins is '打卡记录，每次有效打卡 1 条；同一习惯同日条数不超过目标 N';
comment on column public.check_ins.check_date is '记录所属自然日（按用户时区判定）';
comment on column public.check_ins.kind is 'check=正常打卡，makeup=补签';

create index if not exists check_ins_habit_date_idx on public.check_ins (habit_id, check_date);
create index if not exists check_ins_user_date_idx on public.check_ins (user_id, check_date);

-- 业务规则：归属一致、习惯可用、只能今天打卡/昨天补签、不超过当日目标
create or replace function public.enforce_check_in_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_habit public.habits;
  v_today date;
  v_used  integer;
begin
  v_today := public.user_today(new.user_id);

  if new.check_date is null then
    new.check_date := v_today;
  end if;

  select * into v_habit from public.habits where id = new.habit_id;
  if not found then
    raise exception '习惯不存在';
  end if;

  if v_habit.user_id <> new.user_id then
    raise exception '打卡记录与习惯归属不一致';
  end if;

  if v_habit.deleted_at is not null then
    raise exception '习惯已删除，不能打卡';
  end if;

  if v_habit.is_hidden then
    raise exception '习惯已隐藏，不能打卡';
  end if;

  if new.check_date = v_today then
    if new.kind <> 'check' then
      raise exception '今天的记录只能为正常打卡';
    end if;
  elsif new.check_date = v_today - 1 then
    if new.kind <> 'makeup' then
      raise exception '昨天的记录只能通过补打卡创建';
    end if;
  else
    raise exception '只能打卡今天，或补打卡昨天';
  end if;

  select count(*) into v_used
  from public.check_ins
  where habit_id = new.habit_id
    and check_date = new.check_date;

  if v_used >= v_habit.target_count then
    raise exception '已达到当日目标次数 %', v_habit.target_count;
  end if;

  return new;
end;
$$;

drop trigger if exists check_ins_enforce_rules on public.check_ins;
create trigger check_ins_enforce_rules
before insert on public.check_ins
for each row execute function public.enforce_check_in_rules();

-- ------------------------------------------------------------
-- 5. 行级权限（RLS）：任何读写都限定在当前登录用户范围内
-- ------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.tags      enable row level security;
alter table public.habits    enable row level security;
alter table public.check_ins enable row level security;

-- profiles
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- tags
drop policy if exists tags_select_own on public.tags;
create policy tags_select_own on public.tags
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists tags_insert_own on public.tags;
create policy tags_insert_own on public.tags
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists tags_update_own on public.tags;
create policy tags_update_own on public.tags
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- habits
drop policy if exists habits_select_own on public.habits;
create policy habits_select_own on public.habits
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists habits_insert_own on public.habits;
create policy habits_insert_own on public.habits
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists habits_update_own on public.habits;
create policy habits_update_own on public.habits
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- check_ins
drop policy if exists check_ins_select_own on public.check_ins;
create policy check_ins_select_own on public.check_ins
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists check_ins_insert_own on public.check_ins;
create policy check_ins_insert_own on public.check_ins
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- 仅可取消当天的正常打卡；补签与历史记录不可删除
drop policy if exists check_ins_delete_today on public.check_ins;
create policy check_ins_delete_today on public.check_ins
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and kind = 'check'
    and check_date = public.user_today((select auth.uid()))
  );

-- ------------------------------------------------------------
-- 6. 授权：仅登录用户可访问；软删除表不开放物理删除
-- ------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.tags to authenticated;
grant select, insert, update on public.habits to authenticated;
grant select, insert, delete on public.check_ins to authenticated;

revoke all on public.profiles, public.tags, public.habits, public.check_ins from anon;
revoke delete on public.profiles, public.tags, public.habits from authenticated;
revoke update on public.check_ins from authenticated;
