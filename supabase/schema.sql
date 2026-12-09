-- =====================================================================
-- KPI Master · โครงสร้างฐานข้อมูล (Supabase / PostgreSQL 15+)
-- รันทั้งไฟล์ครั้งเดียวใน Supabase > SQL Editor บนโปรเจกต์ใหม่
-- =====================================================================
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- โครงสร้างองค์กร ----------
create table unit_type (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort int not null default 0
);
create table job_family (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);
create table job_position (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  family_id uuid not null references job_family(id),
  active boolean not null default true
);
create table employee (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit_id uuid,
  position_id uuid references job_position(id),
  manager_id uuid references employee(id),
  start_date date,
  active boolean not null default true,
  check (manager_id is distinct from id)
);
create table org_unit (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type_id uuid not null references unit_type(id),
  parent_id uuid references org_unit(id),
  head_id uuid references employee(id),
  active boolean not null default true,
  check (parent_id is distinct from id)
);
alter table employee add constraint employee_unit_fk foreign key (unit_id) references org_unit(id);
create index on employee(unit_id);
create index on employee(manager_id);
create index on org_unit(parent_id);

-- ---------- บัญชีผู้ใช้ ----------
create table app_user (
  employee_id uuid primary key references employee(id),
  role text not null check (role in ('manager','hr','exec','admin')),
  auth_id uuid unique,
  pin_hash text,
  pin_expires timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- KPI และสกอร์การ์ด ----------
create table kpi_level (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  bind text not null,               -- 'org' | 'position' | 'type:<unit_type.id>'
  sort int not null default 0,
  check (bind in ('org','position') or bind like 'type:%')
);
create table level_weight (
  family_id uuid references job_family(id) on delete cascade,
  level_id uuid references kpi_level(id) on delete cascade,
  weight numeric not null default 0 check (weight >= 0),
  primary key (family_id, level_id)
);
create table rating_band (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_score numeric not null,
  sort int not null default 0
);
create table kpi (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  name_en text not null default '',
  direction text not null default 'up' check (direction in ('up','down')),
  method text not null default 'linear' check (method in ('linear','pass')),
  input text not null default 'value' check (input in ('value','ratio')),
  unit text not null default '%',
  freq text not null default 'monthly' check (freq in ('monthly','annual')),
  calc text not null default '',
  num_label text not null default '',
  den_label text not null default '',
  active boolean not null default true
);
create table scorecard (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references kpi_level(id),
  owner_id uuid not null,           -- org_unit.id หรือ job_position.id ตามระดับ
  unique (level_id, owner_id)
);
create table scorecard_item (
  id uuid primary key default gen_random_uuid(),
  scorecard_id uuid not null references scorecard(id) on delete cascade,
  kpi_id uuid not null references kpi(id),
  weight numeric not null default 0 check (weight >= 0),
  target numeric not null default 0,
  threshold numeric,
  parent_kpi_id uuid references kpi(id),
  sort int not null default 0
);
create index on scorecard_item(scorecard_id);

-- ---------- รอบประเมิน ขั้นตอน ผลงาน ----------
create table cycle (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  freq text not null default 'monthly' check (freq in ('monthly','annual')),
  start_date date not null,
  end_date date not null,
  status text not null default 'open' check (status in ('open','closed')),
  check (end_date >= start_date)
);
create table workflow_step (
  id uuid primary key default gen_random_uuid(),
  sort int not null,
  name text not null,
  actor text not null check (actor in ('manager','head','hr','exec')),
  enabled boolean not null default true
);
create table actual (
  cycle_id uuid not null references cycle(id),
  owner_kind text not null check (owner_kind in ('emp','unit')),
  owner_id uuid not null,
  kpi_id uuid not null references kpi(id),
  n numeric, d numeric, v numeric,
  source text not null default 'manual',
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (cycle_id, owner_id, kpi_id)
);
create table review (
  cycle_id uuid not null references cycle(id),
  employee_id uuid not null references employee(id),
  step int not null default 0,
  primary key (cycle_id, employee_id)
);
create table review_event (
  id bigserial primary key,
  cycle_id uuid not null,
  employee_id uuid not null,
  at timestamptz not null default now(),
  by_name text not null,
  action text not null,
  note text,
  foreign key (cycle_id, employee_id) references review(cycle_id, employee_id)
);
create index on review_event(cycle_id, employee_id);
create table import_batch (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references cycle(id),
  name text not null,
  by_name text not null default '',
  created_by uuid default auth.uid(),
  at timestamptz not null default now(),
  items jsonb not null default '[]',
  undone boolean not null default false
);
create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_name text,
  tbl text not null,
  action text not null,
  row_data jsonb
);
create index on audit_log(at desc);

-- =====================================================================
-- ฟังก์ชันช่วยเรื่องสิทธิ์
-- =====================================================================
create or replace function my_user() returns app_user language sql stable security definer set search_path = public as $$
  select * from app_user where auth_id = auth.uid() and active
$$;
create or replace function my_role() returns text language sql stable security definer set search_path = public as $$
  select role from app_user where auth_id = auth.uid() and active
$$;
create or replace function my_emp() returns uuid language sql stable security definer set search_path = public as $$
  select employee_id from app_user where auth_id = auth.uid() and active
$$;
create or replace function is_staff() returns boolean language sql stable as $$
  select coalesce(my_role() in ('hr','admin'), false)
$$;
create or replace function view_all() returns boolean language sql stable as $$
  select coalesce(my_role() in ('hr','admin','exec'), false)
$$;
-- หน่วยงานที่ฉันเป็นหัวหน้า รวมหน่วยงานย่อยทั้งหมด
create or replace function my_units() returns setof uuid language sql stable security definer set search_path = public as $$
  with recursive t as (
    select id from org_unit where head_id = my_emp() and my_emp() is not null
    union select u.id from org_unit u join t on u.parent_id = t.id)
  select id from t
$$;
-- พนักงานที่ฉันดูแลในฐานะหัวหน้า (ไม่รวมตัวเอง)
create or replace function in_my_team(p_emp uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from employee e where e.id = p_emp and e.id <> coalesce(my_emp(), '00000000-0000-0000-0000-000000000000')
    and (e.manager_id = my_emp() or e.unit_id in (select my_units())))
$$;
create or replace function can_view_emp(p_emp uuid) returns boolean language sql stable as $$
  select view_all() or p_emp = my_emp() or in_my_team(p_emp)
$$;
create or replace function can_edit_actual(p_cycle uuid, p_kind text, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select my_role() in ('manager','hr','admin')
    and exists (select 1 from cycle where id = p_cycle and status = 'open')
    and case when p_kind = 'unit' then is_staff() or p_owner in (select my_units())
             else (is_staff() or in_my_team(p_owner))
                  and coalesce((select step from review where cycle_id = p_cycle and employee_id = p_owner), 0) = 0 end
$$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
do $$ declare t text; begin
  foreach t in array array['unit_type','job_family','job_position','employee','org_unit','kpi_level','level_weight','rating_band','kpi','scorecard','scorecard_item','cycle','workflow_step'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy read_%1$s on %1$I for select to authenticated using (my_role() is not null)', t);
    execute format('create policy write_%1$s on %1$I for all to authenticated using (is_staff()) with check (is_staff())', t);
  end loop;
end $$;

alter table actual enable row level security;
create policy read_actual on actual for select to authenticated using (my_role() is not null and (owner_kind = 'unit' or can_view_emp(owner_id)));
create policy ins_actual on actual for insert to authenticated with check (can_edit_actual(cycle_id, owner_kind, owner_id));
create policy upd_actual on actual for update to authenticated using (can_edit_actual(cycle_id, owner_kind, owner_id)) with check (can_edit_actual(cycle_id, owner_kind, owner_id));
create policy del_actual on actual for delete to authenticated using (can_edit_actual(cycle_id, owner_kind, owner_id));

alter table review enable row level security;
create policy read_review on review for select to authenticated using (can_view_emp(employee_id));
alter table review_event enable row level security;
create policy read_review_event on review_event for select to authenticated using (can_view_emp(employee_id));

alter table import_batch enable row level security;
create policy read_import on import_batch for select to authenticated using (is_staff() or created_by = auth.uid());
create policy ins_import on import_batch for insert to authenticated with check (my_role() in ('manager','hr','admin') and created_by = auth.uid());
create policy upd_import on import_batch for update to authenticated using (is_staff() or created_by = auth.uid()) with check (is_staff() or created_by = auth.uid());

alter table audit_log enable row level security;
create policy read_audit on audit_log for select to authenticated using (is_staff());

alter table app_user enable row level security;
create policy read_app_user on app_user for select to authenticated using (auth_id = auth.uid() or is_staff());

-- ชื่อผู้ทำรายการ (ใช้ในประวัติ)
create or replace function my_name() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select e.name from employee e where e.id = my_emp()), current_user)
$$;
alter table import_batch alter column by_name set default '';
create or replace function set_import_by() returns trigger language plpgsql security definer set search_path = public as $$
begin new.by_name := my_name(); return new; end $$;
create trigger import_by before insert on import_batch for each row execute function set_import_by();

-- =====================================================================
-- ประวัติการใช้งาน (บันทึกทุกการเพิ่ม แก้ ลบ)
-- =====================================================================
create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log(by_name, tbl, action, row_data)
  values (my_name(), tg_table_name, lower(tg_op), case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['unit_type','job_family','job_position','employee','org_unit','kpi_level','level_weight','rating_band','kpi','scorecard','scorecard_item','cycle','workflow_step','actual','import_batch'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on %1$I for each row execute function audit_row()', t);
  end loop;
end $$;
-- app_user: ไม่เก็บ pin_hash ในประวัติ
create or replace function audit_user() returns trigger language plpgsql security definer set search_path = public as $$
declare r app_user := case when tg_op = 'DELETE' then old else new end;
begin
  insert into audit_log(by_name, tbl, action, row_data)
  values (my_name(), 'app_user', lower(tg_op), jsonb_build_object('employee_id', r.employee_id, 'role', r.role, 'active', r.active, 'linked', r.auth_id is not null));
  return null;
end $$;
create trigger audit_app_user after insert or update or delete on app_user for each row execute function audit_user();

-- =====================================================================
-- กันข้อมูลเสีย
-- =====================================================================
-- โครงสร้างหน่วยงานห้ามวนเป็นวง
create or replace function check_unit_cycle() returns trigger language plpgsql as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (select id, parent_id from org_unit where id = new.parent_id
      union select u.id, u.parent_id from org_unit u join up on u.id = up.parent_id)
    select 1 from up where id = new.id) then
    raise exception 'ย้ายหน่วยงานไปอยู่ใต้หน่วยงานย่อยของตัวเองไม่ได้';
  end if;
  return new;
end $$;
create trigger unit_no_cycle before insert or update of parent_id on org_unit for each row execute function check_unit_cycle();

-- สายบังคับบัญชาห้ามวนเป็นวง
create or replace function check_manager_cycle() returns trigger language plpgsql as $$
begin
  if new.manager_id is not null and exists (
    with recursive up as (select id, manager_id from employee where id = new.manager_id
      union select e.id, e.manager_id from employee e join up on e.id = up.manager_id)
    select 1 from up where id = new.id) then
    raise exception 'หัวหน้างานวนกลับมาหาตัวเองไม่ได้';
  end if;
  return new;
end $$;
create trigger employee_no_cycle before insert or update of manager_id on employee for each row execute function check_manager_cycle();

-- รอบที่ปิดแล้วแก้ไม่ได้ (เปิดใหม่ได้โดย HR/ผู้ดูแลระบบเท่านั้น ผ่าน RLS)
create or replace function check_actual_value() returns trigger language plpgsql as $$
begin
  if new.d is not null and new.d < 0 or new.n is not null and new.n < 0 then
    raise exception 'ค่าตัวตั้งและตัวหารต้องไม่ติดลบ';
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger actual_check before insert or update on actual for each row execute function check_actual_value();

-- ห้ามลบระดับที่มีสกอร์การ์ด
create or replace function check_level_delete() returns trigger language plpgsql as $$
begin
  if exists (select 1 from scorecard where level_id = old.id) then
    raise exception 'ระดับนี้ยังมีสกอร์การ์ดอยู่ ลบสกอร์การ์ดของระดับนี้ก่อน';
  end if;
  return old;
end $$;
create trigger level_delete before delete on kpi_level for each row execute function check_level_delete();

-- =====================================================================
-- ตรวจว่ากรอกผลครบหรือยัง (ใช้ก่อนส่งแบบประเมิน)
-- =====================================================================
create or replace function unit_chain(p_unit uuid) returns table(id uuid, type_id uuid, head_id uuid, depth int)
language sql stable security definer set search_path = public as $$
  with recursive up as (select u.id, u.type_id, u.head_id, u.parent_id, 0 as depth from org_unit u where u.id = p_unit
    union all select u.id, u.type_id, u.head_id, u.parent_id, up.depth + 1 from org_unit u join up on u.id = up.parent_id)
  select id, type_id, head_id, depth from up
$$;
create or replace function missing_count(p_cycle uuid, p_emp uuid) returns int language sql stable security definer set search_path = public as $$
  with e as (select * from employee where id = p_emp),
  c as (select * from cycle where id = p_cycle),
  owners as (
    select l.id as level_id,
      case when l.bind = 'org' then (select id from unit_chain((select unit_id from e)) order by depth desc limit 1)
           when l.bind = 'position' then (select position_id from e)
           else (select id from unit_chain((select unit_id from e)) where type_id::text = substr(l.bind, 6) order by depth limit 1) end as owner_id,
      case when l.bind = 'position' then p_emp else null end as emp_owner
    from kpi_level l),
  need as (
    select coalesce(o.emp_owner, o.owner_id) as act_owner, i.kpi_id, k.input
    from owners o join scorecard s on s.level_id = o.level_id and s.owner_id = o.owner_id
    join scorecard_item i on i.scorecard_id = s.id join kpi k on k.id = i.kpi_id
    where not (k.freq = 'annual' and (select freq from c) <> 'annual'))
  select count(*)::int from need
  left join actual a on a.cycle_id = p_cycle and a.owner_id = need.act_owner and a.kpi_id = need.kpi_id
  where case when need.input = 'ratio' then a.n is null or a.d is null or a.d = 0 else a.v is null end
$$;

-- =====================================================================
-- ขั้นตอนอนุมัติ
-- =====================================================================
create or replace function can_act(p_actor text, p_emp uuid) returns boolean language plpgsql stable security definer set search_path = public as $$
declare e employee; h uuid;
begin
  select * into e from employee where id = p_emp;
  if p_actor = 'manager' then
    if e.manager_id is not null then return e.manager_id = my_emp(); end if;
    return coalesce(my_role() in ('hr','admin'), false);
  elsif p_actor = 'head' then
    select head_id into h from unit_chain(e.unit_id) where head_id is not null and head_id <> p_emp order by depth limit 1;
    if h is not null then return h = my_emp(); end if;
    return coalesce(my_role() in ('hr','admin'), false);
  elsif p_actor = 'hr' then return coalesce(my_role() in ('hr','admin'), false);
  else return coalesce(my_role() in ('exec','admin'), false);
  end if;
end $$;

create or replace function review_action(p_cycle uuid, p_emp uuid, p_action text, p_note text default null)
returns int language plpgsql security definer set search_path = public as $$
declare r review; steps workflow_step[]; n int; s workflow_step; missing int;
begin
  if my_role() is null then raise exception 'ไม่มีสิทธิ์ใช้งาน'; end if;
  if not exists (select 1 from cycle where id = p_cycle and status = 'open') then raise exception 'รอบนี้ปิดแล้ว'; end if;
  if not can_view_emp(p_emp) then raise exception 'ไม่มีสิทธิ์ในแบบประเมินนี้'; end if;
  insert into review(cycle_id, employee_id) values (p_cycle, p_emp) on conflict do nothing;
  select * into r from review where cycle_id = p_cycle and employee_id = p_emp for update;
  select array_agg(w order by w.sort) into steps from workflow_step w where w.enabled or w.sort = (select min(sort) from workflow_step);
  n := coalesce(array_length(steps, 1), 0);
  if r.step >= n then raise exception 'แบบประเมินนี้อนุมัติแล้ว'; end if;
  s := steps[r.step + 1];
  if not can_act(s.actor, p_emp) then raise exception 'ขั้นนี้ไม่ใช่หน้าที่ของคุณ'; end if;

  if p_action = 'return' then
    if r.step = 0 then raise exception 'แบบประเมินยังไม่ได้ส่ง'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'ต้องใส่เหตุผลที่ส่งกลับ'; end if;
    update review set step = 0 where cycle_id = p_cycle and employee_id = p_emp;
    insert into review_event(cycle_id, employee_id, by_name, action, note) values (p_cycle, p_emp, my_name(), 'ส่งกลับแก้ไข', p_note);
    return 0;
  elsif p_action = 'advance' then
    if r.step = 0 then
      missing := missing_count(p_cycle, p_emp);
      if missing > 0 then raise exception 'ยังกรอกผลไม่ครบ ขาด % ค่า', missing; end if;
    end if;
    insert into review_event(cycle_id, employee_id, by_name, action, note) values (p_cycle, p_emp, my_name(), s.name, nullif(trim(p_note), ''));
    r.step := r.step + 1;
    while r.step < n and can_act(steps[r.step + 1].actor, p_emp) loop
      insert into review_event(cycle_id, employee_id, by_name, action) values (p_cycle, p_emp, my_name(), steps[r.step + 1].name || ' (ข้ามอัตโนมัติ คนเดียวกับขั้นก่อน)');
      r.step := r.step + 1;
    end loop;
    update review set step = r.step where cycle_id = p_cycle and employee_id = p_emp;
    return r.step;
  end if;
  raise exception 'คำสั่งไม่ถูกต้อง';
end $$;

-- =====================================================================
-- บัญชีผู้ใช้: HR ออก PIN ให้ เจ้าของบัญชีใช้รหัสพนักงาน + PIN ตั้งรหัสผ่านเอง
-- =====================================================================
create or replace function new_pin() returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 8)
$$;

-- ให้สิทธิ์หรือเปลี่ยนบทบาท ถ้ายังไม่เคยเปิดใช้ จะได้ PIN ใหม่กลับมา
create or replace function grant_access(p_code text, p_role text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare e employee; pin text; u app_user;
begin
  if not is_staff() then raise exception 'เฉพาะ HR หรือผู้ดูแลระบบ'; end if;
  if p_role = 'admin' and my_role() <> 'admin' then raise exception 'ให้สิทธิ์ผู้ดูแลระบบได้เฉพาะผู้ดูแลระบบ'; end if;
  select * into e from employee where code = trim(p_code) and active;
  if e.id is null then raise exception 'ไม่พบรหัสพนักงาน %', p_code; end if;
  select * into u from app_user where employee_id = e.id;
  if u.role = 'admin' and my_role() <> 'admin' then raise exception 'แก้สิทธิ์ผู้ดูแลระบบได้เฉพาะผู้ดูแลระบบ'; end if;
  if u.employee_id is not null and u.auth_id is not null then
    update app_user set role = p_role, active = true where employee_id = e.id;
    return null;
  end if;
  pin := new_pin();
  insert into app_user(employee_id, role, pin_hash, pin_expires) values (e.id, p_role, crypt(pin, gen_salt('bf')), now() + interval '14 days')
  on conflict (employee_id) do update set role = excluded.role, pin_hash = excluded.pin_hash, pin_expires = excluded.pin_expires, active = true;
  return pin;
end $$;

-- ออก PIN ใหม่ (ลืมรหัสผ่าน): ตัดบัญชีเดิม ต้องลบผู้ใช้เดิมใน Supabase > Authentication ด้วย
create or replace function reset_access(p_emp uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare pin text := new_pin(); r text;
begin
  if not is_staff() then raise exception 'เฉพาะ HR หรือผู้ดูแลระบบ'; end if;
  select role into r from app_user where employee_id = p_emp;
  if r is null then raise exception 'ยังไม่มีสิทธิ์'; end if;
  if r = 'admin' and my_role() <> 'admin' then raise exception 'เฉพาะผู้ดูแลระบบ'; end if;
  update app_user set auth_id = null, pin_hash = crypt(pin, gen_salt('bf')), pin_expires = now() + interval '14 days', active = true where employee_id = p_emp;
  return pin;
end $$;

create or replace function set_access_active(p_emp uuid, p_active boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'เฉพาะ HR หรือผู้ดูแลระบบ'; end if;
  if p_emp = my_emp() then raise exception 'ปิดสิทธิ์ตัวเองไม่ได้'; end if;
  if (select role from app_user where employee_id = p_emp) = 'admin' and my_role() <> 'admin' then raise exception 'เฉพาะผู้ดูแลระบบ'; end if;
  update app_user set active = p_active where employee_id = p_emp;
end $$;

-- ผู้ใช้ผูกบัญชีล็อกอินของตัวเองด้วยรหัสพนักงาน + PIN
create or replace function claim_account(p_code text, p_pin text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare u app_user;
begin
  if auth.uid() is null then raise exception 'ต้องเข้าสู่ระบบก่อน'; end if;
  if exists (select 1 from app_user where auth_id = auth.uid()) then return (select role from app_user where auth_id = auth.uid()); end if;
  select a.* into u from app_user a join employee e on e.id = a.employee_id
   where e.code = upper(trim(p_code)) or e.code = trim(p_code)
   for update of a;
  if u.employee_id is null or u.auth_id is not null or u.pin_hash is null or not u.active
     or u.pin_expires < now() or u.pin_hash <> crypt(upper(trim(p_pin)), u.pin_hash) then
    raise exception 'รหัสพนักงานหรือ PIN ไม่ถูกต้อง หรือ PIN หมดอายุ';
  end if;
  update app_user set auth_id = auth.uid(), pin_hash = null, pin_expires = null where employee_id = u.employee_id;
  return u.role;
end $$;

-- ใช้ครั้งเดียวตอนติดตั้ง: สร้างผู้ดูแลระบบคนแรก (รันใน SQL Editor เท่านั้น)
create or replace function create_first_admin(p_code text, p_name text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare eid uuid; pin text := new_pin();
begin
  if exists (select 1 from app_user where role = 'admin') then raise exception 'มีผู้ดูแลระบบแล้ว'; end if;
  insert into employee(code, name) values (trim(p_code), p_name) on conflict (code) do update set name = excluded.name returning id into eid;
  insert into app_user(employee_id, role, pin_hash, pin_expires) values (eid, 'admin', crypt(pin, gen_salt('bf')), now() + interval '14 days');
  return 'รหัสพนักงาน ' || p_code || '  PIN ' || pin;
end $$;

-- =====================================================================
-- สิทธิ์ของ role ใน Supabase
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on unit_type, job_family, job_position, employee, org_unit, kpi_level, level_weight, rating_band, kpi, scorecard, scorecard_item, cycle, workflow_step, actual to authenticated;
grant select on review, review_event, audit_log, app_user to authenticated;
grant select, insert, update on import_batch to authenticated;
grant usage on all sequences in schema public to authenticated;
grant execute on function my_user(), my_role(), my_emp(), is_staff(), view_all(), my_units(), in_my_team(uuid), can_view_emp(uuid),
  can_edit_actual(uuid, text, uuid), my_name(), unit_chain(uuid), missing_count(uuid, uuid), can_act(text, uuid),
  review_action(uuid, uuid, text, text), grant_access(text, text), reset_access(uuid), set_access_active(uuid, boolean), claim_account(text, text)
  to authenticated;
-- ฟังก์ชันที่ trigger ใช้ ต้องให้ role ที่ทำรายการเรียกได้
grant execute on function audit_row(), audit_user(), set_import_by(), check_unit_cycle(), check_manager_cycle(), check_actual_value(), check_level_delete(), new_pin() to authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

-- =====================================================================
-- ค่าเริ่มต้น (แก้ได้ในหน้า ตั้งค่า)
-- =====================================================================
insert into unit_type(name, sort) values ('บริษัท', 1), ('ฝ่าย', 2), ('แผนก', 3), ('ทีม', 4);
insert into job_family(name) values ('ผู้บริหาร'), ('พนักงาน');
insert into kpi_level(name, bind, sort) values
  ('Corporate', 'org', 1),
  ('Department', 'type:' || (select id from unit_type where name = 'แผนก'), 2),
  ('Individual', 'position', 3);
insert into level_weight(family_id, level_id, weight)
select f.id, l.id, case f.name when 'ผู้บริหาร' then (array[20,40,40])[l.sort] else (array[10,30,60])[l.sort] end
from job_family f cross join kpi_level l;
insert into rating_band(name, min_score, sort) values
  ('ดีเยี่ยม', 95, 1), ('เกินความคาดหวัง', 85, 2), ('ตามความคาดหวัง', 70, 3), ('ต่ำกว่าความคาดหวังบางส่วน', 50, 4), ('ต่ำกว่าความคาดหวัง', 0, 5);
insert into workflow_step(sort, name, actor) values
  (1, 'หัวหน้างานส่ง', 'manager'), (2, 'ผู้จัดการแผนกยืนยัน', 'head'), (3, 'HR ตรวจ', 'hr'), (4, 'ผู้บริหารอนุมัติ', 'exec');
