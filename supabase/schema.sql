-- INDUCCION 5.0 Camp Management System
-- Run in Supabase SQL Editor as project owner.
create extension if not exists pgcrypto;

create type public.app_role as enum ('super_admin','camp_director','camp_coordinator','registration','finance','academic','team_mentor','volunteer_coordinator','department_supervisor','medical','accommodation','dining','viewer');

create table public.camps (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 code text unique not null,
 start_date date not null,
 end_date date not null,
 institution text not null default 'Thaiba Garden College of Integrated Studies',
 created_at timestamptz not null default now()
);
insert into public.camps(name,code,start_date,end_date) values ('INDUCCION 5.0','INDUCCION-2026','2026-12-21','2026-12-24') on conflict(code) do nothing;
create or replace function public.default_camp_id()
returns uuid language sql stable security definer set search_path=public
as $$ select id from public.camps where code='INDUCCION-2026' limit 1 $$;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null,
 role public.app_role not null default 'viewer',
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.teams (
 id uuid primary key default gen_random_uuid(),
 camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
 name text not null, code text not null, leader_name text, mentor_id uuid references public.profiles(id),
 created_at timestamptz not null default now(), unique(camp_id,code)
);
create table public.students (
 id uuid primary key default gen_random_uuid(),
 camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
 registration_no text unique,
 full_name text not null, dob date, gender text, class_grade text, institution text,
 district text, address text, parent_name text, parent_phone text, emergency_phone text,
 status text not null default 'pending' check(status in ('pending','verified','approved','waitlisted','cancelled')),
 team_id uuid references public.teams(id) on delete set null,
 created_at timestamptz not null default now()
);
create sequence if not exists public.student_registration_seq start 1;
create or replace function public.assign_registration_no()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 if new.registration_no is null or trim(new.registration_no) = '' then
   new.registration_no := 'IND26-' || lpad(nextval('public.student_registration_seq')::text, 5, '0');
 end if;
 return new;
end $$;
create trigger students_registration_no
before insert on public.students
for each row execute function public.assign_registration_no();

create table public.sessions (
 id uuid primary key default gen_random_uuid(),
 camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
 title text not null, session_date date not null, start_time time, end_time time,
 venue text, lead_name text, notes text, created_at timestamptz not null default now()
);
create table public.attendance_records (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.students(id) on delete cascade,
 session_label text not null default 'General attendance',
 attendance_date date not null default current_date,
 status text not null check(status in ('present','absent','late','excused')),
 marked_by uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 unique(student_id,session_label,attendance_date)
);
create table public.staff_assignments (
 id uuid primary key default gen_random_uuid(),
 camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
 profile_id uuid references public.profiles(id) on delete set null,
 staff_name text not null, department text not null, duty text not null, venue text, shift text,
 created_at timestamptz not null default now()
);
create table public.volunteers (
 id uuid primary key default gen_random_uuid(),
 student_id uuid references public.students(id) on delete cascade,
 department text not null, supervisor_id uuid references public.profiles(id),
 duty text, status text not null default 'assigned',
 created_at timestamptz not null default now()
);
create table public.tasks (
 id uuid primary key default gen_random_uuid(), title text not null, description text,
 assigned_to uuid references public.profiles(id), due_at timestamptz,
 status text not null default 'pending', created_at timestamptz not null default now()
);
create table public.announcements (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null,
 priority text not null default 'normal', created_by uuid references public.profiles(id),
 created_at timestamptz not null default now()
);
create table public.audit_logs (
 id bigint generated always as identity primary key,
 actor_id uuid references public.profiles(id), action text not null,
 table_name text not null, record_id text, details jsonb,
 created_at timestamptz not null default now()
);

-- Helper: role lookup from trusted profile row.
create or replace function public.has_role(allowed public.app_role[])
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active=true and p.role=any(allowed)) $$;
create or replace function public.can_read_camp()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active=true) $$;

alter table public.profiles enable row level security;
alter table public.camps enable row level security;
alter table public.teams enable row level security;
alter table public.students enable row level security;
alter table public.sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.staff_assignments enable row level security;
alter table public.volunteers enable row level security;
alter table public.tasks enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: users can see own profile; admins & coordinators can see all.
create policy "profile self or admin read" on public.profiles for select to authenticated using (id=auth.uid() or public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]));
create policy "admin manages profiles" on public.profiles for all to authenticated using (public.has_role(array['super_admin']::public.app_role[])) with check (public.has_role(array['super_admin']::public.app_role[]));

create policy "signed-in staff read camps" on public.camps for select to authenticated using(public.can_read_camp());
create policy "admins manage camps" on public.camps for all to authenticated using(public.has_role(array['super_admin']::public.app_role[])) with check(public.has_role(array['super_admin']::public.app_role[]));

create policy "staff read teams" on public.teams for select to authenticated using(public.can_read_camp());
create policy "coord manage teams" on public.teams for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]));

create policy "staff read students" on public.students for select to authenticated using(public.can_read_camp());
create policy "registration and admin manage students" on public.students for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[]));

create policy "staff read sessions" on public.sessions for select to authenticated using(public.can_read_camp());
create policy "academic and admin manage sessions" on public.sessions for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]));

create policy "staff read attendance" on public.attendance_records for select to authenticated using(public.can_read_camp());
create policy "staff mark attendance" on public.attendance_records for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[]));
create policy "staff update attendance" on public.attendance_records for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[]));

create policy "staff read assignments" on public.staff_assignments for select to authenticated using(public.can_read_camp());
create policy "coord manage assignments" on public.staff_assignments for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]));

create policy "staff read volunteers" on public.volunteers for select to authenticated using(public.can_read_camp());
create policy "coord manage volunteers" on public.volunteers for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]));

create policy "staff read tasks" on public.tasks for select to authenticated using(public.can_read_camp());
create policy "coord manage tasks" on public.tasks for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','department_supervisor']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','department_supervisor']::public.app_role[]));

create policy "staff read announcements" on public.announcements for select to authenticated using(public.can_read_camp());
create policy "coord manage announcements" on public.announcements for all to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])) with check(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]));

create policy "admin read audit" on public.audit_logs for select to authenticated using(public.has_role(array['super_admin','camp_director']::public.app_role[]));
create policy "authenticated audit insert" on public.audit_logs for insert to authenticated with check(actor_id=auth.uid());

-- Add four starter teams.
insert into public.teams(name,code) values
('Team 1','T01'),('Team 2','T02'),('Team 3','T03'),('Team 4','T04')
on conflict(camp_id,code) do nothing;

-- Ensure authenticated users have table/sequence privileges (enforced by RLS policies above).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Granular permissions, user emails, and role permission templates.
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists permissions jsonb not null default '{}'::jsonb;

create table if not exists public.role_permissions (
 role public.app_role primary key,
 permissions jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now()
);
alter table public.role_permissions enable row level security;

drop policy if exists "staff read role_permissions" on public.role_permissions;
create policy "staff read role_permissions" on public.role_permissions for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manages role_permissions" on public.role_permissions;
create policy "admin manages role_permissions" on public.role_permissions for all to authenticated using (public.has_role(array['super_admin']::public.app_role[])) with check (public.has_role(array['super_admin']::public.app_role[]));

drop policy if exists "admin delete attendance" on public.attendance_records;
create policy "admin delete attendance" on public.attendance_records for delete to authenticated using (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]));

grant select, insert, update, delete on public.role_permissions to authenticated;

alter table public.staff_assignments add column if not exists profile_id uuid references public.profiles(id) on delete set null;

-- Custom roles with display names and module-level RLS support.
alter table public.profiles alter column role drop default;
alter table public.profiles alter column role type text using role::text;
alter table public.profiles alter column role set default 'viewer';

alter table public.role_permissions alter column role type text using role::text;
alter table public.role_permissions add column if not exists display_name text;
alter table public.role_permissions add column if not exists description text;
alter table public.role_permissions add column if not exists is_system boolean not null default false;
alter table public.role_permissions add column if not exists created_at timestamptz not null default now();

create or replace function public.has_role(allowed public.app_role[])
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active=true and p.role = any(allowed::text[])) $$;

create or replace function public.has_module_access(mod text, act text)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(
    select 1
    from public.profiles p
    left join public.role_permissions rp on rp.role = p.role
    where p.id = auth.uid()
      and p.active = true
      and (
        p.role = 'super_admin'
        or coalesce(
          (p.permissions -> mod ->> act)::boolean,
          (rp.permissions -> mod ->> act)::boolean,
          false
        )
      )
  )
$$;

drop policy if exists "coord manage teams" on public.teams;
create policy "coord insert teams" on public.teams for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]) or public.has_module_access('teams','create'));
create policy "coord update teams" on public.teams for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]) or public.has_module_access('teams','edit')) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]) or public.has_module_access('teams','edit'));
create policy "coord delete teams" on public.teams for delete to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[]) or public.has_module_access('teams','delete'));

drop policy if exists "registration and admin manage students" on public.students;
create policy "students insert policy" on public.students for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[]) or public.has_module_access('students','create'));
create policy "students update policy" on public.students for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[]) or public.has_module_access('students','edit')) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[]) or public.has_module_access('students','edit'));
create policy "students delete policy" on public.students for delete to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[]) or public.has_module_access('students','delete'));

drop policy if exists "academic and admin manage sessions" on public.sessions;
create policy "sessions insert policy" on public.sessions for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) or public.has_module_access('schedule','create'));
create policy "sessions update policy" on public.sessions for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) or public.has_module_access('schedule','edit')) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) or public.has_module_access('schedule','edit'));
create policy "sessions delete policy" on public.sessions for delete to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) or public.has_module_access('schedule','delete'));

drop policy if exists "staff mark attendance" on public.attendance_records;
drop policy if exists "staff update attendance" on public.attendance_records;
drop policy if exists "admin delete attendance" on public.attendance_records;
create policy "staff mark attendance" on public.attendance_records for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[]) or public.has_module_access('attendance','create'));
create policy "staff update attendance" on public.attendance_records for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[]) or public.has_module_access('attendance','edit')) with check(public.has_role(array['super_admin','camp_director','camp_coordinator','registration','team_mentor','department_supervisor']::public.app_role[]) or public.has_module_access('attendance','edit'));
create policy "admin delete attendance" on public.attendance_records for delete to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('attendance','delete'));

drop policy if exists "coord manage assignments" on public.staff_assignments;
create policy "staff insert policy" on public.staff_assignments for insert to authenticated with check(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('staff','create'));
create policy "staff update policy" on public.staff_assignments for update to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('staff','edit')) with check(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('staff','edit'));
create policy "staff delete policy" on public.staff_assignments for delete to authenticated using(public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('staff','delete'));

create or replace function public.admin_confirm_user(target_user_id uuid)
returns void language plpgsql security definer set search_path=public,auth
as $$
begin
  if not public.has_role(array['super_admin']::public.app_role[]) then
    raise exception 'Only active super_admin can confirm users';
  end if;
  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = target_user_id;
end
$$;
grant execute on function public.admin_confirm_user(uuid) to authenticated;

-- Hierarchical division/zone registration structure (divisional_head, sub_user, joint_director).
alter table public.profiles add column if not exists staff_code text;
alter table public.profiles add column if not exists division text;
alter table public.profiles add column if not exists zone text;
alter table public.profiles add column if not exists parent_user_id uuid references public.profiles(id) on delete set null;

alter table public.students add column if not exists division text;
alter table public.students add column if not exists zone text;
alter table public.students add column if not exists registered_by uuid references public.profiles(id) on delete set null default auth.uid();

create or replace function public.can_access_student(st_div text, st_zone text, st_reg_by uuid)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active = true
      and (
        p.role not in ('divisional_head', 'sub_user')
        or (
          p.role = 'divisional_head' and (
            st_reg_by = auth.uid()
            or (p.division is not null and st_div is not null and lower(trim(st_div)) = lower(trim(p.division)))
            or exists (
              select 1 from public.profiles sub
              where sub.id = st_reg_by and sub.parent_user_id = auth.uid()
            )
          )
        )
        or (
          p.role = 'sub_user' and (
            st_reg_by = auth.uid()
            or (
              p.zone is not null and st_zone is not null
              and lower(trim(st_zone)) = lower(trim(p.zone))
              and (p.division is null or st_div is null or lower(trim(st_div)) = lower(trim(p.division)))
            )
          )
        )
      )
  )
$$;

create or replace function public.can_read_profile(target_id uuid, target_parent uuid, target_div text)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active = true
      and (
        target_id = auth.uid()
        or p.role in ('super_admin','camp_director','camp_coordinator','volunteer_coordinator','joint_director','hr_assistant','hod_tma')
        or (
          p.role = 'divisional_head' and (
            target_parent = auth.uid()
            or (p.division is not null and target_div is not null and lower(trim(target_div)) = lower(trim(p.division)))
          )
        )
      )
  )
$$;

drop policy if exists "profile self or admin read" on public.profiles;
create policy "profile self or admin read" on public.profiles
  for select to authenticated
  using (public.can_read_profile(id, parent_user_id, division));

drop policy if exists "staff read students" on public.students;
create policy "staff read students" on public.students
  for select to authenticated
  using (
    public.can_read_camp()
    and public.is_student_window_open()
    and public.can_access_student(division, zone, registered_by)
  );

drop policy if exists "students insert policy" on public.students;
create policy "students insert policy" on public.students
  for insert to authenticated
  with check (
    public.is_student_window_open()
    and (public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
      or public.has_module_access('students','create'))
    and public.can_access_student(division, zone, coalesce(registered_by, auth.uid()))
  );

drop policy if exists "students update policy" on public.students;
create policy "students update policy" on public.students
  for update to authenticated
  using (
    public.is_student_window_open()
    and (public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
      or public.has_module_access('students','edit'))
    and public.can_access_student(division, zone, registered_by)
  )
  with check (
    public.is_student_window_open()
    and (public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
      or public.has_module_access('students','edit'))
    and public.can_access_student(division, zone, registered_by)
  );

drop policy if exists "students delete policy" on public.students;
create policy "students delete policy" on public.students
  for delete to authenticated
  using (
    public.is_student_window_open()
    and (public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
      or public.has_module_access('students','delete'))
    and public.can_access_student(division, zone, registered_by)
  );

-- Admin-configurable time period for student operations.
alter table public.camps add column if not exists registration_window_enabled boolean not null default false;
alter table public.camps add column if not exists registration_start_at timestamptz;
alter table public.camps add column if not exists registration_end_at timestamptz;
alter table public.camps add column if not exists registration_window_scope text not null default 'all_non_admin';
alter table public.camps add column if not exists registration_window_note text;

create or replace function public.is_student_window_open()
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(
    select 1
    from public.profiles p
    join public.camps c on c.id = public.default_camp_id()
    where p.id = auth.uid()
      and p.active = true
      and (
        p.role in ('super_admin', 'camp_director', 'camp_coordinator', 'registration')
        or c.registration_window_enabled = false
        or (
          c.registration_window_scope = 'division_subusers'
          and p.role not in ('divisional_head', 'sub_user')
        )
        or (
          (c.registration_start_at is null or now() >= c.registration_start_at)
          and (c.registration_end_at is null or now() <= c.registration_end_at)
        )
      )
  )
$$;

create or replace function public.get_registration_analytics()
returns table(division text, zone text, registered_by uuid, status text, total bigint)
language sql stable security definer set search_path=public
as $$
  select
    coalesce(nullif(trim(s.division), ''), 'Unassigned') as division,
    coalesce(nullif(trim(s.zone), ''), 'Unassigned') as zone,
    s.registered_by,
    s.status,
    count(*)::bigint as total
  from public.students s
  join public.profiles p on p.id = auth.uid() and p.active = true
  where
    p.role in ('super_admin','camp_director','camp_coordinator','joint_director','hr_assistant','hod_tma')
    or (
      p.role = 'divisional_head' and (
        s.registered_by = auth.uid()
        or (p.division is not null and s.division is not null and lower(trim(s.division)) = lower(trim(p.division)))
        or exists (
          select 1 from public.profiles sub
          where sub.id = s.registered_by and sub.parent_user_id = auth.uid()
        )
      )
    )
  group by 1, 2, 3, 4;
$$;
grant execute on function public.get_registration_analytics() to authenticated;

-- Configured zones under Divisions & Divisional Heads.
create table if not exists public.division_zones (
  id uuid primary key default gen_random_uuid(),
  division text not null,
  head_id uuid references public.profiles(id) on delete set null,
  zone_name text not null,
  created_at timestamptz not null default now(),
  unique(division, zone_name)
);

alter table public.division_zones enable row level security;

drop policy if exists "staff read division_zones" on public.division_zones;
create policy "staff read division_zones" on public.division_zones
  for select to authenticated
  using (
    exists(
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true
        and (
          p.role not in ('divisional_head', 'sub_user')
          or head_id = auth.uid()
          or (p.division is not null and lower(trim(division)) = lower(trim(p.division)))
        )
    )
  );

drop policy if exists "admin manages division_zones" on public.division_zones;
create policy "admin manages division_zones" on public.division_zones
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]));

grant select, insert, update, delete on public.division_zones to authenticated;
grant all on public.division_zones to service_role;

-- Camp arrival check-in tracking on students
alter table public.students add column if not exists arrived boolean not null default false;
alter table public.students add column if not exists arrived_at timestamptz;
alter table public.students add column if not exists arrived_by uuid references public.profiles(id) on delete set null;

create or replace function public.mark_student_arrival(target_ids uuid[], is_arrived boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user'))
      and (public.has_module_access('attendance','edit') or public.has_module_access('students','edit'))
    )
  ) then
    raise exception 'Permission denied to update camp arrival status';
  end if;

  update public.students
  set
    arrived = is_arrived,
    arrived_at = case when is_arrived then coalesce(arrived_at, now()) else null end,
    arrived_by = case when is_arrived then auth.uid() else null end
  where id = any(target_ids);
end;
$$;
grant execute on function public.mark_student_arrival(uuid[], boolean) to authenticated;

-- Team-specific periods, assigned teachers, team mentor access, and set time windows
create table if not exists public.camp_periods (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  team_id uuid references public.teams(id) on delete cascade,
  period_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  period_name text not null,
  start_time time not null,
  end_time time not null,
  teacher_id uuid references public.profiles(id) on delete set null,
  teacher_name text,
  allow_team_mentor boolean not null default true,
  enforce_time_window boolean not null default true,
  venue text,
  created_at timestamptz not null default now()
);

alter table public.camp_periods enable row level security;

drop policy if exists "staff read camp_periods" on public.camp_periods;
create policy "staff read camp_periods" on public.camp_periods
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage camp_periods" on public.camp_periods;
create policy "admin manage camp_periods" on public.camp_periods
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]));

grant select, insert, update, delete on public.camp_periods to authenticated;
grant all on public.camp_periods to service_role;

alter table public.attendance_records add column if not exists period_id uuid references public.camp_periods(id) on delete set null;
create unique index if not exists attendance_records_student_period_uidx
  on public.attendance_records(student_id, period_id) where period_id is not null;

create or replace function public.can_mark_period_attendance(p_period_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.camp_periods cp
    join public.students s on s.id = p_student_id
    join public.profiles me on me.id = auth.uid() and me.active = true
    left join public.teams t on t.id = s.team_id
    where cp.id = p_period_id
      and coalesce(cp.attendance_required, true) = true
      and (cp.team_id is null or s.team_id = cp.team_id)
      and (
        me.role in ('super_admin', 'camp_director', 'camp_coordinator')
        or (
          (
            cp.teacher_id = auth.uid()
            or auth.uid() = any(coalesce(cp.teacher_ids, '{}'::uuid[]))
            or (cp.allow_team_mentor = true and t.mentor_id = auth.uid())
          )
          and (
            cp.enforce_time_window = false
            or (
              (now() at time zone 'Asia/Kolkata')::date = cp.period_date
              and (now() at time zone 'Asia/Kolkata')::time >= cp.start_time
              and (now() at time zone 'Asia/Kolkata')::time <= cp.end_time
            )
          )
        )
      )
  );
$$;

drop policy if exists "staff mark attendance" on public.attendance_records;
create policy "staff mark attendance" on public.attendance_records
  for insert to authenticated
  with check (
    public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])
    or (
      period_id is not null
      and public.can_mark_period_attendance(period_id, student_id)
    )
    or (
      period_id is null
      and (
        public.has_role(array['registration','team_mentor','department_supervisor','academic']::public.app_role[])
        or public.has_module_access('attendance','edit')
      )
    )
  );

-- Final Written Exam, Exam Halls, Invigilators, Viva Desks (2 Judges per Desk) & Marks
alter table public.camps add column if not exists written_exam_max_marks numeric not null default 100;
alter table public.camps add column if not exists viva_exam_max_marks numeric not null default 50;
alter table public.camps add column if not exists written_exam_title text not null default 'Final Written Examination';
alter table public.camps add column if not exists viva_exam_title text not null default 'Final Viva Voce';

create table if not exists public.exam_halls (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  hall_code text not null,
  hall_name text not null,
  capacity integer,
  exam_date date,
  start_time time,
  end_time time,
  invigilator_id uuid references public.profiles(id) on delete set null,
  invigilator_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.viva_desks (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  desk_code text not null,
  desk_name text not null,
  desk_user_id uuid references public.profiles(id) on delete set null,
  judge_1_name text,
  judge_2_name text,
  room_location text,
  created_at timestamptz not null default now()
);

alter table public.exam_halls enable row level security;
alter table public.viva_desks enable row level security;

drop policy if exists "staff read exam_halls" on public.exam_halls;
create policy "staff read exam_halls" on public.exam_halls
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage exam_halls" on public.exam_halls;
create policy "admin manage exam_halls" on public.exam_halls
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]));

drop policy if exists "staff read viva_desks" on public.viva_desks;
create policy "staff read viva_desks" on public.viva_desks
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage viva_desks" on public.viva_desks;
create policy "admin manage viva_desks" on public.viva_desks
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]));

grant select, insert, update, delete on public.exam_halls to authenticated;
grant select, insert, update, delete on public.viva_desks to authenticated;
grant all on public.exam_halls to service_role;
grant all on public.viva_desks to service_role;

alter table public.students add column if not exists exam_hall_id uuid references public.exam_halls(id) on delete set null;
alter table public.students add column if not exists hall_seat_no text;
alter table public.students add column if not exists written_exam_attendance text not null default 'unmarked';
alter table public.students add column if not exists written_exam_marks numeric;
alter table public.students add column if not exists written_exam_remarks text;
alter table public.students add column if not exists written_exam_graded_at timestamptz;
alter table public.students add column if not exists written_exam_graded_by uuid references public.profiles(id) on delete set null;
alter table public.students add column if not exists viva_desk_id uuid references public.viva_desks(id) on delete set null;
alter table public.students add column if not exists viva_judge1_marks numeric;
alter table public.students add column if not exists viva_judge2_marks numeric;
alter table public.students add column if not exists viva_marks numeric;
alter table public.students add column if not exists viva_remarks text;
alter table public.students add column if not exists viva_graded_at timestamptz;
alter table public.students add column if not exists viva_graded_by uuid references public.profiles(id) on delete set null;

create or replace function public.assign_students_to_hall(
  p_hall_id uuid,
  p_student_ids uuid[],
  p_seat_prefix text default 'SEAT'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_idx int := 0;
  v_id uuid;
  v_max_existing int := 0;
  v_prefix text;
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) then
    raise exception 'Permission denied to assign exam halls';
  end if;

  if p_hall_id is null then
    update public.students set exam_hall_id = null, hall_seat_no = null where id = any(p_student_ids);
    return;
  end if;

  v_prefix := coalesce(nullif(trim(p_seat_prefix), ''), 'H');
  select count(*) into v_max_existing from public.students where exam_hall_id = p_hall_id and not (id = any(p_student_ids));

  foreach v_id in array p_student_ids loop
    v_idx := v_idx + 1;
    update public.students
    set
      exam_hall_id = p_hall_id,
      hall_seat_no = v_prefix || '-' || lpad((v_max_existing + v_idx)::text, 2, '0')
    where id = v_id;
  end loop;
end;
$$;

create or replace function public.assign_students_to_desk(
  p_desk_id uuid,
  p_student_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) then
    raise exception 'Permission denied to assign viva desks';
  end if;

  update public.students set viva_desk_id = p_desk_id where id = any(p_student_ids);
end;
$$;

create or replace function public.mark_written_exam_attendance(
  p_student_id uuid,
  p_hall_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('unmarked', 'present', 'absent') then
    raise exception 'Invalid attendance status';
  end if;

  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or exists (
      select 1 from public.exam_halls eh
      join public.students s on s.id = p_student_id
      where eh.id = p_hall_id and s.exam_hall_id = p_hall_id and eh.invigilator_id = auth.uid()
    )
  ) then
    raise exception 'Permission denied: only Admin or the assigned Hall Invigilator can mark attendance here';
  end if;

  update public.students set written_exam_attendance = p_status where id = p_student_id;
end;
$$;

create or replace function public.save_written_exam_marks(
  p_student_id uuid,
  p_marks numeric,
  p_remarks text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) then
    raise exception 'Permission denied to save written exam marks';
  end if;

  update public.students
  set
    written_exam_marks = p_marks,
    written_exam_remarks = nullif(trim(p_remarks), ''),
    written_exam_graded_at = now(),
    written_exam_graded_by = auth.uid()
  where id = p_student_id;
end;
$$;

create or replace function public.save_viva_marks(
  p_student_id uuid,
  p_judge1_marks numeric,
  p_judge2_marks numeric,
  p_remarks text default null
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_final numeric;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or exists (
      select 1 from public.students s
      join public.viva_desks vd on vd.id = s.viva_desk_id
      where s.id = p_student_id and vd.desk_user_id = auth.uid()
    )
  ) then
    raise exception 'Permission denied: only Admin or the assigned Viva Desk account can score this student';
  end if;

  if p_judge1_marks is not null and p_judge2_marks is not null then
    v_final := round((p_judge1_marks + p_judge2_marks) / 2.0, 2);
  else
    v_final := coalesce(p_judge1_marks, p_judge2_marks);
  end if;

  update public.students
  set
    viva_judge1_marks = p_judge1_marks,
    viva_judge2_marks = p_judge2_marks,
    viva_marks = v_final,
    viva_remarks = nullif(trim(p_remarks), ''),
    viva_graded_at = now(),
    viva_graded_by = auth.uid()
  where id = p_student_id;

  return v_final;
end;
$$;

grant execute on function public.assign_students_to_hall(uuid, uuid[], text) to authenticated;
grant execute on function public.assign_students_to_desk(uuid, uuid[]) to authenticated;
grant execute on function public.mark_written_exam_attendance(uuid, uuid, text) to authenticated;
grant execute on function public.save_written_exam_marks(uuid, numeric, text) to authenticated;
grant execute on function public.save_viva_marks(uuid, numeric, numeric, text) to authenticated;

-- Registration Counter: fee config, custom arrival fields, payment tracking & receipts
alter table public.camps add column if not exists camp_fee_amount numeric not null default 0;
alter table public.camps add column if not exists camp_fee_required boolean not null default false;
alter table public.camps add column if not exists arrival_extra_fields jsonb not null default '[]'::jsonb;

drop policy if exists "admins manage camps" on public.camps;
create policy "admins manage camps" on public.camps
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]));

alter table public.students add column if not exists fee_paid boolean not null default false;
alter table public.students add column if not exists fee_amount numeric;
alter table public.students add column if not exists fee_paid_at timestamptz;
alter table public.students add column if not exists fee_paid_by uuid references public.profiles(id) on delete set null;
alter table public.students add column if not exists fee_payment_mode text;
alter table public.students add column if not exists fee_receipt_no text;
alter table public.students add column if not exists arrival_data jsonb not null default '{}'::jsonb;

create unique index if not exists students_fee_receipt_no_uidx
  on public.students(fee_receipt_no) where fee_receipt_no is not null;

create sequence if not exists public.fee_receipt_seq start 1;

create or replace function public.process_counter_checkin(
  p_student_id uuid,
  p_student_updates jsonb default '{}'::jsonb,
  p_arrival_data jsonb default '{}'::jsonb,
  p_mark_arrived boolean default true,
  p_fee_paid boolean default false,
  p_fee_amount numeric default null,
  p_fee_payment_mode text default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.students;
  v_receipt text;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user')
      )
      and (public.has_module_access('attendance','edit') or public.has_module_access('students','edit'))
    )
  ) then
    raise exception 'Permission denied for counter check-in';
  end if;

  select * into v_row from public.students where id = p_student_id for update;
  if not found then
    raise exception 'Student record not found';
  end if;

  if p_fee_paid then
    v_receipt := coalesce(nullif(trim(v_row.fee_receipt_no), ''), 'RCP26-' || lpad(nextval('public.fee_receipt_seq')::text, 5, '0'));
  else
    v_receipt := null;
  end if;

  update public.students
  set
    full_name = case when p_student_updates ? 'full_name' then coalesce(nullif(trim(p_student_updates->>'full_name'), ''), full_name) else full_name end,
    dob = case when p_student_updates ? 'dob' then nullif(trim(p_student_updates->>'dob'), '')::date else dob end,
    gender = case when p_student_updates ? 'gender' then nullif(trim(p_student_updates->>'gender'), '') else gender end,
    class_grade = case when p_student_updates ? 'class_grade' then nullif(trim(p_student_updates->>'class_grade'), '') else class_grade end,
    institution = case when p_student_updates ? 'institution' then nullif(trim(p_student_updates->>'institution'), '') else institution end,
    parent_name = case when p_student_updates ? 'parent_name' then nullif(trim(p_student_updates->>'parent_name'), '') else parent_name end,
    parent_phone = case when p_student_updates ? 'parent_phone' then nullif(trim(p_student_updates->>'parent_phone'), '') else parent_phone end,
    emergency_phone = case when p_student_updates ? 'emergency_phone' then nullif(trim(p_student_updates->>'emergency_phone'), '') else emergency_phone end,
    division = case when p_student_updates ? 'division' then nullif(trim(p_student_updates->>'division'), '') else division end,
    zone = case when p_student_updates ? 'zone' then nullif(trim(p_student_updates->>'zone'), '') else zone end,
    team_id = case when p_student_updates ? 'team_id' then nullif(trim(p_student_updates->>'team_id'), '')::uuid else team_id end,
    arrival_data = coalesce(arrival_data, '{}'::jsonb) || coalesce(p_arrival_data, '{}'::jsonb),
    arrived = p_mark_arrived,
    arrived_at = case when p_mark_arrived then coalesce(arrived_at, now()) else null end,
    arrived_by = case when p_mark_arrived then coalesce(arrived_by, auth.uid()) else null end,
    fee_paid = p_fee_paid,
    fee_amount = case when p_fee_paid then coalesce(p_fee_amount, fee_amount, 0) else null end,
    fee_paid_at = case when p_fee_paid then coalesce(fee_paid_at, now()) else null end,
    fee_paid_by = case when p_fee_paid then coalesce(fee_paid_by, auth.uid()) else null end,
    fee_payment_mode = case when p_fee_paid then coalesce(nullif(trim(p_fee_payment_mode), ''), 'Cash') else null end,
    fee_receipt_no = v_receipt
  where id = p_student_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.process_counter_checkin(uuid, jsonb, jsonb, boolean, boolean, numeric, text) to authenticated;
grant usage, select on sequence public.fee_receipt_seq to authenticated;

-- Archiving not-arrived students + on-spot registration + pre-camp entrance exam marks
alter table public.students add column if not exists archived boolean not null default false;
alter table public.students add column if not exists archived_at timestamptz;
alter table public.students add column if not exists archived_by uuid references public.profiles(id) on delete set null;
alter table public.students add column if not exists registered_on_spot boolean not null default false;
alter table public.students add column if not exists exam_required boolean not null default false;
alter table public.students add column if not exists exam_marks numeric;
alter table public.students add column if not exists exam_max_marks numeric;
alter table public.students add column if not exists exam_status text not null default 'not_required';
alter table public.students add column if not exists exam_remarks text;
alter table public.students add column if not exists exam_graded_at timestamptz;
alter table public.students add column if not exists exam_graded_by uuid references public.profiles(id) on delete set null;

create or replace function public.archive_students(
  target_ids uuid[] default null,
  archive_not_arrived boolean default false,
  is_archived boolean default true
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) then
    raise exception 'Permission denied to archive students';
  end if;

  if archive_not_arrived then
    update public.students
    set
      archived = true,
      archived_at = now(),
      archived_by = auth.uid()
    where arrived = false and archived = false;
    get diagnostics v_count = row_count;
    return v_count;
  end if;

  update public.students
  set
    archived = is_archived,
    archived_at = case when is_archived then now() else null end,
    archived_by = case when is_archived then auth.uid() else null end
  where id = any(target_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.register_counter_student(
  p_student jsonb,
  p_arrival_data jsonb default '{}'::jsonb,
  p_exam_required boolean default true,
  p_mark_arrived boolean default false,
  p_fee_paid boolean default false,
  p_fee_amount numeric default null,
  p_fee_payment_mode text default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.students;
  v_receipt text;
  v_name text;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user'))
      and (public.has_module_access('students','create') or public.has_module_access('attendance','edit'))
    )
  ) then
    raise exception 'Permission denied to register student at counter';
  end if;

  v_name := nullif(trim(p_student->>'full_name'), '');
  if v_name is null then
    raise exception 'Student full name is required';
  end if;

  if p_fee_paid then
    v_receipt := 'RCP26-' || lpad(nextval('public.fee_receipt_seq')::text, 5, '0');
  else
    v_receipt := null;
  end if;

  insert into public.students (
    full_name, dob, gender, camp_id, class_grade, institution,
    parent_name, parent_phone, emergency_phone, division, zone, team_id,
    registered_by, status, registered_on_spot, exam_required, exam_status,
    arrival_data, arrived, arrived_at, arrived_by,
    fee_paid, fee_amount, fee_paid_at, fee_paid_by, fee_payment_mode, fee_receipt_no
  ) values (
    v_name,
    nullif(trim(p_student->>'dob'), '')::date,
    nullif(trim(p_student->>'gender'), ''),
    coalesce(
      nullif(trim(p_student->>'camp_id'), '')::uuid,
      case
        when upper(coalesce(nullif(trim(p_student->>'gender'), ''), '')) = 'FEMALE' then public.default_girls_camp_id()
        else public.default_boys_camp_id()
      end
    ),
    nullif(trim(p_student->>'class_grade'), ''),
    nullif(trim(p_student->>'institution'), ''),
    nullif(trim(p_student->>'parent_name'), ''),
    nullif(trim(p_student->>'parent_phone'), ''),
    nullif(trim(p_student->>'emergency_phone'), ''),
    nullif(trim(p_student->>'division'), ''),
    nullif(trim(p_student->>'zone'), ''),
    nullif(trim(p_student->>'team_id'), '')::uuid,
    auth.uid(), 'pending', true, p_exam_required,
    case when p_exam_required then 'pending' else 'not_required' end,
    coalesce(p_arrival_data, '{}'::jsonb),
    p_mark_arrived,
    case when p_mark_arrived then now() else null end,
    case when p_mark_arrived then auth.uid() else null end,
    p_fee_paid,
    case when p_fee_paid then coalesce(p_fee_amount, 0) else null end,
    case when p_fee_paid then now() else null end,
    case when p_fee_paid then auth.uid() else null end,
    case when p_fee_paid then coalesce(nullif(trim(p_fee_payment_mode), ''), 'Cash') else null end,
    v_receipt
  )
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.save_student_exam_marks(
  p_student_id uuid,
  p_marks numeric,
  p_max_marks numeric,
  p_status text default 'passed',
  p_remarks text default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.students;
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[]) then
    raise exception 'Permission denied to save exam marks';
  end if;

  update public.students
  set
    exam_required = true,
    exam_marks = p_marks,
    exam_max_marks = p_max_marks,
    exam_status = case when p_status in ('pending','passed','failed','not_required') then p_status else 'pending' end,
    exam_remarks = nullif(trim(p_remarks), ''),
    exam_graded_at = now(),
    exam_graded_by = auth.uid()
  where id = p_student_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.archive_students(uuid[], boolean, boolean) to authenticated;
grant execute on function public.register_counter_student(jsonb, jsonb, boolean, boolean, boolean, numeric, text) to authenticated;
grant execute on function public.save_student_exam_marks(uuid, numeric, numeric, text, text) to authenticated;

drop policy if exists "staff update attendance" on public.attendance_records;
create policy "staff update attendance" on public.attendance_records
  for update to authenticated
  using (
    public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])
    or (
      period_id is not null
      and public.can_mark_period_attendance(period_id, student_id)
    )
    or (
      period_id is null
      and (
        public.has_role(array['registration','team_mentor','department_supervisor','academic']::public.app_role[])
        or public.has_module_access('attendance','edit')
      )
    )
  )
  with check (
    public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])
    or (
      period_id is not null
      and public.can_mark_period_attendance(period_id, student_id)
    )
    or (
      period_id is null
      and (
        public.has_role(array['registration','team_mentor','department_supervisor','academic']::public.app_role[])
        or public.has_module_access('attendance','edit')
      )
    )
  );

-- Dormitories, custom seat numbering, auto-assign on arrival & admin seat transfers
create table if not exists public.dormitories (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  room_name text not null,
  gender_scope text not null default 'ALL' check (gender_scope in ('ALL','MALE','FEMALE')),
  max_seats integer not null check (max_seats > 0),
  seat_prefix text not null default 'S-',
  seat_start_number integer not null default 1,
  seat_numbers jsonb not null default '[]'::jsonb,
  display_order integer not null default 1,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.dormitories enable row level security;

drop policy if exists "staff read dormitories" on public.dormitories;
create policy "staff read dormitories" on public.dormitories
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage dormitories" on public.dormitories;
create policy "admin manage dormitories" on public.dormitories
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation']::public.app_role[]))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation']::public.app_role[]));

grant select, insert, update, delete on public.dormitories to authenticated;
grant all on public.dormitories to service_role;

alter table public.students add column if not exists dormitory_id uuid references public.dormitories(id) on delete set null;
alter table public.students add column if not exists dorm_seat_index integer;
alter table public.students add column if not exists dorm_seat_no text;

create unique index if not exists students_dorm_seat_uidx
  on public.students(dormitory_id, dorm_seat_index)
  where dormitory_id is not null and dorm_seat_index is not null and archived = false;

create or replace function public.resolve_dorm_seat_label(d public.dormitories, idx integer)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(trim(d.seat_numbers ->> (idx - 1)), ''),
    coalesce(d.seat_prefix, '') || lpad((coalesce(d.seat_start_number, 1) + idx - 1)::text, 2, '0')
  );
$$;

create or replace function public.auto_assign_dorm_seat(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_dorm public.dormitories;
  v_idx integer;
  v_label text;
  v_gender text;
begin
  perform pg_advisory_xact_lock(hashtext('dorm_seat_assign'));

  select * into v_student from public.students where id = p_student_id;
  if not found or v_student.dormitory_id is not null then
    return;
  end if;

  v_gender := upper(coalesce(trim(v_student.gender), ''));

  for v_dorm in
    select *
    from public.dormitories d
    where (
      (v_gender in ('MALE','FEMALE') and d.gender_scope = v_gender)
      or d.gender_scope = 'ALL'
    )
    order by
      case when v_gender in ('MALE','FEMALE') and d.gender_scope = v_gender then 0 else 1 end,
      d.display_order asc,
      d.created_at asc
  loop
    select gs into v_idx
    from generate_series(1, v_dorm.max_seats) as gs
    where not exists (
      select 1 from public.students s
      where s.dormitory_id = v_dorm.id
        and s.dorm_seat_index = gs
        and s.archived = false
    )
    order by gs asc
    limit 1;

    if v_idx is not null then
      v_label := public.resolve_dorm_seat_label(v_dorm, v_idx);
      update public.students
      set
        dormitory_id = v_dorm.id,
        dorm_seat_index = v_idx,
        dorm_seat_no = v_label
      where id = p_student_id;
      return;
    end if;
  end loop;
end;
$$;

create or replace function public.admin_assign_dorm_seat(
  p_student_id uuid,
  p_dormitory_id uuid,
  p_seat_index integer default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dorm public.dormitories;
  v_idx integer;
  v_label text;
  v_row public.students;
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation']::public.app_role[]) then
    raise exception 'Permission denied to edit or transfer dormitory seats';
  end if;

  perform pg_advisory_xact_lock(hashtext('dorm_seat_assign'));

  if p_dormitory_id is null then
    update public.students
    set dormitory_id = null, dorm_seat_index = null, dorm_seat_no = null
    where id = p_student_id
    returning * into v_row;
    return v_row;
  end if;

  select * into v_dorm from public.dormitories where id = p_dormitory_id;
  if not found then
    raise exception 'Dormitory not found';
  end if;

  if p_seat_index is not null then
    if p_seat_index < 1 or p_seat_index > v_dorm.max_seats then
      raise exception 'Seat index out of range (1..%)', v_dorm.max_seats;
    end if;
    if exists (
      select 1 from public.students
      where dormitory_id = p_dormitory_id and dorm_seat_index = p_seat_index and id <> p_student_id and archived = false
    ) then
      raise exception 'That seat is already occupied by another student';
    end if;
    v_idx := p_seat_index;
  else
    select gs into v_idx
    from generate_series(1, v_dorm.max_seats) as gs
    where not exists (
      select 1 from public.students s
      where s.dormitory_id = p_dormitory_id and s.dorm_seat_index = gs and s.id <> p_student_id and s.archived = false
    )
    order by gs asc
    limit 1;
    if v_idx is null then
      raise exception 'Dormitory "%" is full', v_dorm.room_name;
    end if;
  end if;

  v_label := public.resolve_dorm_seat_label(v_dorm, v_idx);
  update public.students
  set
    dormitory_id = v_dorm.id,
    dorm_seat_index = v_idx,
    dorm_seat_no = v_label
  where id = p_student_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.admin_auto_assign_pending_dorms()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_st record;
  v_assigned int := 0;
begin
  if not public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation']::public.app_role[]) then
    raise exception 'Permission denied';
  end if;

  for v_st in
    select id from public.students
    where arrived = true and archived = false and dormitory_id is null
    order by arrived_at asc nulls last, created_at asc
  loop
    perform public.auto_assign_dorm_seat(v_st.id);
    if exists (select 1 from public.students where id = v_st.id and dormitory_id is not null) then
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  return v_assigned;
end;
$$;

grant execute on function public.admin_assign_dorm_seat(uuid, uuid, integer) to authenticated;
grant execute on function public.admin_auto_assign_pending_dorms() to authenticated;

-- Joint Sessions & Team Period Sync Fields
alter table public.sessions
  add column if not exists is_joint boolean not null default false,
  add column if not exists joint_teacher_ids uuid[] not null default '{}';

alter table public.camp_periods
  add column if not exists session_id uuid references public.sessions(id) on delete cascade,
  add column if not exists subject text,
  add column if not exists is_joint boolean not null default false,
  add column if not exists teacher_ids uuid[] not null default '{}';

alter table public.sessions
  add column if not exists attendance_required boolean not null default true,
  add column if not exists session_kind text not null default 'team';

alter table public.camp_periods
  add column if not exists attendance_required boolean not null default true;

create index if not exists camp_periods_session_idx on public.camp_periods(session_id);

-- First-class Divisions & Multi-Head Assignments for Divisions & Zones
create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  head_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.divisions enable row level security;

drop policy if exists "staff read divisions" on public.divisions;
create policy "staff read divisions" on public.divisions
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manages divisions" on public.divisions;
create policy "admin manages divisions" on public.divisions
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('divisions','edit'))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[]) or public.has_module_access('divisions','edit'));

grant select, insert, update, delete on public.divisions to authenticated;
grant all on public.divisions to service_role;

alter table public.division_zones
  add column if not exists head_ids uuid[] not null default '{}';

drop policy if exists "staff read division_zones" on public.division_zones;
create policy "staff read division_zones" on public.division_zones
  for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true
        and (
          p.role not in ('divisional_head', 'sub_user')
          or division_zones.head_id = auth.uid()
          or auth.uid() = any(coalesce(division_zones.head_ids, '{}'::uuid[]))
          or (p.division is not null and lower(trim(p.division)) = lower(trim(division_zones.division)))
        )
    )
  );


-- Boys (IND26-Bxxxx) & Girls (IND26-Gxxxx) Registration ID Series, Presence Tracking & Audit Logs
create sequence if not exists public.student_reg_boys_seq start 1;
create sequence if not exists public.student_reg_girls_seq start 1;

alter table public.students
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

alter table public.attendance_records
  add column if not exists updated_at timestamptz not null default now();

alter table public.profiles
  add column if not exists last_login_at timestamptz,
  add column if not exists last_logout_at timestamptz,
  add column if not exists last_seen_at timestamptz;

create table if not exists public.user_session_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  user_name text,
  user_email text,
  user_role text,
  event_type text not null check (event_type in ('login', 'logout')),
  user_agent text,
  created_at timestamptz not null default now()
);


-- Student Sick Bay & Medical Monitoring
alter table public.students
  add column if not exists is_sick boolean not null default false,
  add column if not exists sick_reason text,
  add column if not exists sick_notes text,
  add column if not exists sick_since timestamptz,
  add column if not exists sick_marked_by uuid references public.profiles(id) on delete set null,
  add column if not exists sick_recovered_at timestamptz;

create table if not exists public.student_sick_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  reason text not null,
  notes text,
  status text not null default 'sick' check (status in ('sick', 'recovered')),
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz not null default now(),
  recovered_by uuid references public.profiles(id) on delete set null,
  recovered_at timestamptz
);


-- Result Publishing, Eligibility & Student/Parent Notices
alter table public.students
  add column if not exists result_published boolean not null default false,
  add column if not exists result_published_at timestamptz,
  add column if not exists result_published_by uuid references public.profiles(id) on delete set null,
  add column if not exists eligibility_status text not null default 'pending',
  add column if not exists eligibility_remarks text;

create table if not exists public.student_notices (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  title text not null,
  body text not null,
  priority text not null default 'normal' check (priority in ('normal', 'important', 'urgent')),
  target_scope text not null default 'all' check (target_scope in ('all', 'selected')),
  target_student_ids uuid[] not null default '{}',
  created_by uuid references public.profiles(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now()
);


-- Public QR Certificate Verification RPC
create or replace function public.verify_student_certificate(p_lookup text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := trim(coalesce(p_lookup, ''));
  v_reg_clean text;
  v_st record;
begin
  if v_clean = '' then
    return jsonb_build_object('valid', false, 'reason', 'Missing certificate lookup code');
  end if;

  v_reg_clean := regexp_replace(upper(v_clean), '^CERT-', '');

  select
    s.id,
    s.full_name,
    s.registration_no,
    s.class_grade,
    s.gender,
    s.division,
    s.zone,
    s.institution,
    s.arrived,
    s.result_published,
    s.result_published_at,
    s.eligibility_status,
    s.eligibility_remarks,
    t.code as team_code,
    t.name as team_name
  into v_st
  from public.students s
  left join public.teams t on t.id = s.team_id
  where s.archived = false
    and (
      upper(coalesce(s.registration_no, '')) = v_reg_clean
      or s.id::text = v_clean
    )
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'No active certificate record matches this ID.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'certificate_code', 'CERT-' || coalesce(nullif(v_st.registration_no, ''), left(v_st.id::text, 8)),
    'student_name', v_st.full_name,
    'registration_no', v_st.registration_no,
    'class_grade', v_st.class_grade,
    'gender', v_st.gender,
    'division', v_st.division,
    'zone', v_st.zone,
    'institution', v_st.institution,
    'team_code', v_st.team_code,
    'team_name', v_st.team_name,
    'arrived', v_st.arrived,
    'result_published', coalesce(v_st.result_published, false),
    'result_published_at', v_st.result_published_at,
    'eligibility_status', coalesce(v_st.eligibility_status, 'pending'),
    'eligibility_remarks', v_st.eligibility_remarks,
    'camp_name', 'INDUCCION 5.0',
    'camp_dates', '21–24 December 2026',
    'host_institution', 'Thaiba Garden College of Integrated Studies'
  );
end;
$$;

grant execute on function public.verify_student_certificate(text) to anon, authenticated;


-- Allow Divisional Heads & Zone Sub-Users to view published results of their added students even after registration window closes
drop policy if exists "staff read students" on public.students;
create policy "staff read students" on public.students
  for select to authenticated
  using (
    public.can_read_camp()
    and (public.is_student_window_open() or coalesce(result_published, false) = true)
    and public.can_access_student(division, zone, registered_by)
  );

create or replace function public.get_my_published_student_results()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp record;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select written_exam_max_marks, viva_exam_max_marks, written_exam_title, viva_exam_title
  into v_camp
  from public.camps
  where code = 'INDUCCION-2026'
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'registration_no', s.registration_no,
        'full_name', s.full_name,
        'gender', s.gender,
        'class_grade', s.class_grade,
        'division', s.division,
        'zone', s.zone,
        'institution', s.institution,
        'parent_name', s.parent_name,
        'parent_phone', s.parent_phone,
        'registered_by', s.registered_by,
        'registered_by_name', reg.full_name,
        'team_code', t.code,
        'team_name', t.name,
        'arrived', coalesce(s.arrived, false),
        'written_exam_marks', s.written_exam_marks,
        'written_exam_max_marks', coalesce(v_camp.written_exam_max_marks, 100),
        'viva_marks', s.viva_marks,
        'viva_exam_max_marks', coalesce(v_camp.viva_exam_max_marks, 50),
        'result_published', s.result_published,
        'result_published_at', s.result_published_at,
        'eligibility_status', coalesce(s.eligibility_status, 'pending'),
        'eligibility_remarks', s.eligibility_remarks
      )
      order by
        case coalesce(s.eligibility_status, 'pending')
          when 'eligible' then 1
          when 'waitlisted' then 2
          when 'not_eligible' then 3
          else 4
        end,
        s.full_name asc
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.students s
  left join public.teams t on t.id = s.team_id
  left join public.profiles reg on reg.id = s.registered_by
  where coalesce(s.archived, false) = false
    and coalesce(s.result_published, false) = true
    and public.can_access_student(s.division, s.zone, s.registered_by);

  return v_rows;
end;
$$;

grant execute on function public.get_my_published_student_results() to authenticated;


-- TGCIS Campuses, Final Exam Pass Marking & Post-Result Campus Allotment
create table if not exists public.tgcis_campuses (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  campus_code text not null unique,
  campus_name text not null,
  location text,
  max_capacity integer not null default 50 check (max_capacity >= 0),
  gender_policy text not null default 'all' check (gender_policy in ('all','MALE','FEMALE')),
  in_charge_name text,
  in_charge_phone text,
  notes text,
  active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tgcis_campuses enable row level security;

drop policy if exists "staff read tgcis_campuses" on public.tgcis_campuses;
create policy "staff read tgcis_campuses" on public.tgcis_campuses
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage tgcis_campuses" on public.tgcis_campuses;
create policy "admin manage tgcis_campuses" on public.tgcis_campuses
  for all to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true
        and (
          p.role::text in ('super_admin','camp_director','camp_coordinator','academic')
          or public.has_module_access('campuses','edit')
        )
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true
        and (
          p.role::text in ('super_admin','camp_director','camp_coordinator','academic')
          or public.has_module_access('campuses','edit')
        )
    )
  );

grant select, insert, update, delete on public.tgcis_campuses to authenticated;
grant all on public.tgcis_campuses to service_role;

alter table public.students
  add column if not exists final_pass_status text not null default 'pending' check (final_pass_status in ('pending','passed','failed')),
  add column if not exists final_passed_at timestamptz,
  add column if not exists final_passed_by uuid references public.profiles(id) on delete set null,
  add column if not exists assigned_campus_id uuid references public.tgcis_campuses(id) on delete set null,
  add column if not exists campus_assigned_at timestamptz,
  add column if not exists campus_assigned_by uuid references public.profiles(id) on delete set null;

drop function if exists public.save_written_exam_marks(uuid, numeric, text);
create or replace function public.save_written_exam_marks(
  p_student_id uuid,
  p_marks numeric,
  p_remarks text default null,
  p_pass_status text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_pass text := nullif(lower(trim(coalesce(p_pass_status, ''))), '');
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or public.has_module_access('exams','edit')
  ) then
    raise exception 'Permission denied to save written exam marks';
  end if;

  if v_clean_pass is not null and v_clean_pass not in ('pending','passed','failed') then
    raise exception 'Invalid pass status: %', v_clean_pass;
  end if;

  update public.students
  set
    written_exam_marks = p_marks,
    written_exam_remarks = nullif(trim(p_remarks), ''),
    written_exam_graded_at = now(),
    written_exam_graded_by = auth.uid(),
    final_pass_status = coalesce(v_clean_pass, final_pass_status),
    final_passed_at = case when v_clean_pass is not null then now() else final_passed_at end,
    final_passed_by = case when v_clean_pass is not null then auth.uid() else final_passed_by end
  where id = p_student_id;
end;
$$;

drop function if exists public.save_viva_marks(uuid, numeric, numeric, text);
create or replace function public.save_viva_marks(
  p_student_id uuid,
  p_judge1_marks numeric,
  p_judge2_marks numeric,
  p_remarks text default null,
  p_pass_status text default null
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_final numeric;
  v_clean_pass text := nullif(lower(trim(coalesce(p_pass_status, ''))), '');
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or public.has_module_access('exams','edit')
    or exists (
      select 1 from public.students s
      join public.viva_desks vd on vd.id = s.viva_desk_id
      where s.id = p_student_id and vd.desk_user_id = auth.uid()
    )
  ) then
    raise exception 'Permission denied: only Admin or the assigned Viva Desk account can score this student';
  end if;

  if v_clean_pass is not null and v_clean_pass not in ('pending','passed','failed') then
    raise exception 'Invalid pass status: %', v_clean_pass;
  end if;

  if p_judge1_marks is not null and p_judge2_marks is not null then
    v_final := round((p_judge1_marks + p_judge2_marks) / 2.0, 2);
  else
    v_final := coalesce(p_judge1_marks, p_judge2_marks);
  end if;

  update public.students
  set
    viva_judge1_marks = p_judge1_marks,
    viva_judge2_marks = p_judge2_marks,
    viva_marks = v_final,
    viva_remarks = nullif(trim(p_remarks), ''),
    viva_graded_at = now(),
    viva_graded_by = auth.uid(),
    final_pass_status = coalesce(v_clean_pass, final_pass_status),
    final_passed_at = case when v_clean_pass is not null then now() else final_passed_at end,
    final_passed_by = case when v_clean_pass is not null then auth.uid() else final_passed_by end
  where id = p_student_id;

  return v_final;
end;
$$;

create or replace function public.admin_set_final_pass_status(
  p_student_ids uuid[],
  p_pass_status text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(coalesce(p_pass_status, 'pending')));
  v_cnt integer := 0;
begin
  if v_clean not in ('pending','passed','failed') then
    raise exception 'Invalid final pass status: %', v_clean;
  end if;

  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or public.has_module_access('exams','edit')
  ) then
    raise exception 'Permission denied to update pass status';
  end if;

  update public.students
  set
    final_pass_status = v_clean,
    final_passed_at = now(),
    final_passed_by = auth.uid()
  where id = any(coalesce(p_student_ids, '{}'::uuid[]));

  get diagnostics v_cnt = row_count;
  return v_cnt;
end;
$$;

create or replace function public.admin_assign_students_to_campus(
  p_campus_id uuid,
  p_student_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campus public.tgcis_campuses%rowtype;
  v_existing integer := 0;
  v_incoming integer := 0;
  v_bad_gender integer := 0;
  v_cnt integer := 0;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','academic']::public.app_role[])
    or public.has_module_access('campuses','edit')
  ) then
    raise exception 'Permission denied to assign students to TGCIS campuses';
  end if;

  if p_campus_id is null then
    update public.students
    set
      assigned_campus_id = null,
      campus_assigned_at = null,
      campus_assigned_by = null
    where id = any(coalesce(p_student_ids, '{}'::uuid[]));
    get diagnostics v_cnt = row_count;
    return v_cnt;
  end if;

  select * into v_campus from public.tgcis_campuses where id = p_campus_id for update;
  if not found then
    raise exception 'TGCIS Campus not found';
  end if;

  if v_campus.gender_policy <> 'all' then
    select count(*) into v_bad_gender
    from public.students
    where id = any(coalesce(p_student_ids, '{}'::uuid[]))
      and upper(coalesce(gender, '')) <> upper(v_campus.gender_policy);
    if v_bad_gender > 0 then
      raise exception 'Campus % only accommodates % students (% mismatch).', v_campus.campus_name, v_campus.gender_policy, v_bad_gender;
    end if;
  end if;

  select count(*) into v_existing
  from public.students
  where assigned_campus_id = p_campus_id
    and coalesce(archived, false) = false
    and not (id = any(coalesce(p_student_ids, '{}'::uuid[])));

  select count(distinct x) into v_incoming
  from unnest(coalesce(p_student_ids, '{}'::uuid[])) as x;

  if v_existing + v_incoming > v_campus.max_capacity then
    raise exception 'Campus capacity exceeded for % (% / % seats available).',
      v_campus.campus_name, greatest(0, v_campus.max_capacity - v_existing), v_campus.max_capacity;
  end if;

  update public.students
  set
    assigned_campus_id = p_campus_id,
    campus_assigned_at = now(),
    campus_assigned_by = auth.uid()
  where id = any(coalesce(p_student_ids, '{}'::uuid[]));

  get diagnostics v_cnt = row_count;
  return v_cnt;
end;
$$;

grant execute on function public.save_written_exam_marks(uuid, numeric, text, text) to authenticated;
grant execute on function public.save_viva_marks(uuid, numeric, numeric, text, text) to authenticated;
grant execute on function public.admin_set_final_pass_status(uuid[], text) to authenticated;
grant execute on function public.admin_assign_students_to_campus(uuid, uuid[]) to authenticated;


-- Super-Admin-Only Credentials Vault for visible user passwords in Admin Users tab
create table if not exists public.user_credentials_vault (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  visible_password text not null,
  updated_at timestamptz not null default now()
);

alter table public.user_credentials_vault enable row level security;

drop policy if exists "super_admin manage user_credentials_vault" on public.user_credentials_vault;
create policy "super_admin manage user_credentials_vault" on public.user_credentials_vault
  for all to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true and p.role::text = 'super_admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.active = true and p.role::text = 'super_admin'
    )
  );

grant select, insert, update, delete on public.user_credentials_vault to authenticated;
grant all on public.user_credentials_vault to service_role;

-- =====================================================================
-- 2 Registration Counters (2 Staffs per Counter, 1 Shared Account each)
-- + Auto-Assign Teams on Arrival up to Team Capacity (default 20)
-- =====================================================================

create table if not exists public.counter_desks (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid references public.camps(id) on delete cascade default public.default_camp_id(),
  counter_code text not null,
  counter_name text not null,
  account_user_id uuid references public.profiles(id) on delete set null,
  staff_1_name text,
  staff_2_name text,
  venue text default 'MAIN GATE',
  notes text,
  created_at timestamptz not null default now(),
  unique (camp_id, counter_code)
);

alter table public.counter_desks enable row level security;

drop policy if exists "staff read counter_desks" on public.counter_desks;
create policy "staff read counter_desks" on public.counter_desks
  for select to authenticated using (public.can_read_camp());

drop policy if exists "admin manage counter_desks" on public.counter_desks;
create policy "admin manage counter_desks" on public.counter_desks
  for all to authenticated
  using (
    public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])
    or public.has_module_access('schedule','edit')
  )
  with check (
    public.has_role(array['super_admin','camp_director','camp_coordinator']::public.app_role[])
    or public.has_module_access('schedule','edit')
  );

grant select, insert, update, delete on public.counter_desks to authenticated;
grant all on public.counter_desks to service_role;

insert into public.counter_desks (camp_id, counter_code, counter_name, venue, notes)
values
  (public.default_camp_id(), 'C01', 'Counter 1', 'MAIN GATE', '2 staffs sharing 1 counter account · Open walk-in queue for all students'),
  (public.default_camp_id(), 'C02', 'Counter 2', 'MAIN GATE', '2 staffs sharing 1 counter account · Open walk-in queue for all students')
on conflict (camp_id, counter_code) do nothing;

alter table public.teams
  add column if not exists max_capacity integer not null default 20,
  add column if not exists display_order integer not null default 1;

-- Backfill display_order sequentially for existing teams if still 1
with ordered_teams as (
  select id, row_number() over (order by code asc, created_at asc) as rn
  from public.teams
)
update public.teams t
set display_order = o.rn
from ordered_teams o
where t.id = o.id and t.display_order = 1 and o.rn > 1;

create or replace function public.auto_assign_student_team(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_team public.teams;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('team_auto_assign'));

  select * into v_student from public.students where id = p_student_id;
  if not found or v_student.team_id is not null or coalesce(v_student.archived, false) then
    return;
  end if;

  for v_team in
    select *
    from public.teams t
    where t.camp_id = coalesce(v_student.camp_id, public.default_camp_id())
      and coalesce(t.max_capacity, 20) > 0
    order by coalesce(t.display_order, 1) asc, t.code asc, t.created_at asc
  loop
    select count(*) into v_count
    from public.students s
    where s.team_id = v_team.id
      and coalesce(s.archived, false) = false;

    if v_count < coalesce(v_team.max_capacity, 20) then
      update public.students
      set team_id = v_team.id
      where id = p_student_id;
      return;
    end if;
  end loop;
end;
$$;

create or replace function public.admin_auto_assign_pending_teams()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_st record;
  v_assigned integer := 0;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[])
    or public.has_module_access('teams','edit')
  ) then
    raise exception 'Permission denied to auto-assign teams';
  end if;

  for v_st in
    select id
    from public.students
    where arrived = true
      and coalesce(archived, false) = false
      and team_id is null
    order by arrived_at asc nulls last, created_at asc
  loop
    perform public.auto_assign_student_team(v_st.id);
    if exists (select 1 from public.students where id = v_st.id and team_id is not null) then
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  return v_assigned;
end;
$$;

create or replace function public.admin_reassign_student_team(
  p_student_id uuid,
  p_team_id uuid,
  p_ignore_capacity boolean default false
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
  v_count integer;
  v_row public.students;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','volunteer_coordinator']::public.app_role[])
    or public.has_module_access('teams','edit')
    or public.has_module_access('students','edit')
  ) then
    raise exception 'Permission denied to reassign student team';
  end if;

  perform pg_advisory_xact_lock(hashtext('team_auto_assign'));

  if p_team_id is null then
    update public.students
    set team_id = null
    where id = p_student_id
    returning * into v_row;
    return v_row;
  end if;

  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception 'Team not found';
  end if;

  if not p_ignore_capacity then
    select count(*) into v_count
    from public.students s
    where s.team_id = p_team_id
      and coalesce(s.archived, false) = false
      and s.id <> p_student_id;
    if v_count >= coalesce(v_team.max_capacity, 20) then
      raise exception 'Team % (%) is already full (% / %)', v_team.code, v_team.name, v_count, v_team.max_capacity;
    end if;
  end if;

  update public.students
  set team_id = p_team_id
  where id = p_student_id
  returning * into v_row;

  return v_row;
end;
$$;

-- Ensure arrival check-in & on-spot registration auto-assign both Dorm Seat & Team (up to max_capacity)
create or replace function public.process_counter_checkin(
  p_student_id uuid,
  p_student_updates jsonb default '{}'::jsonb,
  p_arrival_data jsonb default '{}'::jsonb,
  p_mark_arrived boolean default true,
  p_fee_paid boolean default false,
  p_fee_amount numeric default null,
  p_fee_payment_mode text default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.students;
  v_receipt text;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user')
      )
      and (public.has_module_access('attendance','edit') or public.has_module_access('students','edit'))
    )
  ) then
    raise exception 'Permission denied for counter check-in';
  end if;

  select * into v_row from public.students where id = p_student_id for update;
  if not found then
    raise exception 'Student record not found';
  end if;

  if p_fee_paid then
    v_receipt := coalesce(nullif(trim(v_row.fee_receipt_no), ''), 'RCP26-' || lpad(nextval('public.fee_receipt_seq')::text, 5, '0'));
  else
    v_receipt := null;
  end if;

  update public.students
  set
    full_name = case when p_student_updates ? 'full_name' then coalesce(nullif(trim(p_student_updates->>'full_name'), ''), full_name) else full_name end,
    dob = case when p_student_updates ? 'dob' then nullif(trim(p_student_updates->>'dob'), '')::date else dob end,
    gender = case when p_student_updates ? 'gender' then nullif(trim(p_student_updates->>'gender'), '') else gender end,
    class_grade = case when p_student_updates ? 'class_grade' then nullif(trim(p_student_updates->>'class_grade'), '') else class_grade end,
    institution = case when p_student_updates ? 'institution' then nullif(trim(p_student_updates->>'institution'), '') else institution end,
    parent_name = case when p_student_updates ? 'parent_name' then nullif(trim(p_student_updates->>'parent_name'), '') else parent_name end,
    parent_phone = case when p_student_updates ? 'parent_phone' then nullif(trim(p_student_updates->>'parent_phone'), '') else parent_phone end,
    emergency_phone = case when p_student_updates ? 'emergency_phone' then nullif(trim(p_student_updates->>'emergency_phone'), '') else emergency_phone end,
    division = case when p_student_updates ? 'division' then nullif(trim(p_student_updates->>'division'), '') else division end,
    zone = case when p_student_updates ? 'zone' then nullif(trim(p_student_updates->>'zone'), '') else zone end,
    team_id = case when p_student_updates ? 'team_id' then nullif(trim(p_student_updates->>'team_id'), '')::uuid else team_id end,
    arrival_data = coalesce(arrival_data, '{}'::jsonb) || coalesce(p_arrival_data, '{}'::jsonb),
    arrived = p_mark_arrived,
    arrived_at = case when p_mark_arrived then coalesce(arrived_at, now()) else null end,
    arrived_by = case when p_mark_arrived then coalesce(arrived_by, auth.uid()) else null end,
    fee_paid = p_fee_paid,
    fee_amount = case when p_fee_paid then coalesce(p_fee_amount, fee_amount, 0) else null end,
    fee_paid_at = case when p_fee_paid then coalesce(fee_paid_at, now()) else null end,
    fee_paid_by = case when p_fee_paid then coalesce(fee_paid_by, auth.uid()) else null end,
    fee_payment_mode = case when p_fee_paid then coalesce(nullif(trim(p_fee_payment_mode), ''), 'Cash') else null end,
    fee_receipt_no = v_receipt
  where id = p_student_id
  returning * into v_row;

  if p_mark_arrived then
    perform public.auto_assign_dorm_seat(p_student_id);
    perform public.auto_assign_student_team(p_student_id);
    select * into v_row from public.students where id = p_student_id;
  end if;

  return v_row;
end;
$$;

create or replace function public.register_counter_student(
  p_student jsonb,
  p_arrival_data jsonb default '{}'::jsonb,
  p_exam_required boolean default true,
  p_mark_arrived boolean default false,
  p_fee_paid boolean default false,
  p_fee_amount numeric default null,
  p_fee_payment_mode text default null
)
returns public.students
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.students;
  v_receipt text;
  v_name text;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user'))
      and (public.has_module_access('students','create') or public.has_module_access('attendance','edit'))
    )
  ) then
    raise exception 'Permission denied to register student at counter';
  end if;

  v_name := nullif(trim(p_student->>'full_name'), '');
  if v_name is null then
    raise exception 'Student full name is required';
  end if;

  if p_fee_paid then
    v_receipt := 'RCP26-' || lpad(nextval('public.fee_receipt_seq')::text, 5, '0');
  else
    v_receipt := null;
  end if;

  insert into public.students (
    full_name, dob, gender, camp_id, class_grade, institution,
    parent_name, parent_phone, emergency_phone, division, zone, team_id,
    registered_by, status, registered_on_spot, exam_required, exam_status,
    arrival_data, arrived, arrived_at, arrived_by,
    fee_paid, fee_amount, fee_paid_at, fee_paid_by, fee_payment_mode, fee_receipt_no
  ) values (
    v_name,
    nullif(trim(p_student->>'dob'), '')::date,
    nullif(trim(p_student->>'gender'), ''),
    coalesce(
      nullif(trim(p_student->>'camp_id'), '')::uuid,
      case
        when upper(coalesce(nullif(trim(p_student->>'gender'), ''), '')) = 'FEMALE' then public.default_girls_camp_id()
        else public.default_boys_camp_id()
      end
    ),
    nullif(trim(p_student->>'class_grade'), ''),
    nullif(trim(p_student->>'institution'), ''),
    nullif(trim(p_student->>'parent_name'), ''),
    nullif(trim(p_student->>'parent_phone'), ''),
    nullif(trim(p_student->>'emergency_phone'), ''),
    nullif(trim(p_student->>'division'), ''),
    nullif(trim(p_student->>'zone'), ''),
    nullif(trim(p_student->>'team_id'), '')::uuid,
    auth.uid(), 'pending', true, p_exam_required,
    case when p_exam_required then 'pending' else 'not_required' end,
    coalesce(p_arrival_data, '{}'::jsonb),
    p_mark_arrived,
    case when p_mark_arrived then now() else null end,
    case when p_mark_arrived then auth.uid() else null end,
    p_fee_paid,
    case when p_fee_paid then coalesce(p_fee_amount, 0) else null end,
    case when p_fee_paid then now() else null end,
    case when p_fee_paid then auth.uid() else null end,
    case when p_fee_paid then coalesce(nullif(trim(p_fee_payment_mode), ''), 'Cash') else null end,
    v_receipt
  ) returning * into v_row;

  if p_mark_arrived then
    perform public.auto_assign_dorm_seat(v_row.id);
    perform public.auto_assign_student_team(v_row.id);
    select * into v_row from public.students where id = v_row.id;
  end if;

  return v_row;
end;
$$;

grant execute on function public.auto_assign_student_team(uuid) to authenticated;
grant execute on function public.admin_auto_assign_pending_teams() to authenticated;
grant execute on function public.admin_reassign_student_team(uuid, uuid, boolean) to authenticated;
grant execute on function public.process_counter_checkin(uuid, jsonb, jsonb, boolean, boolean, numeric, text) to authenticated;
grant execute on function public.register_counter_student(jsonb, jsonb, boolean, boolean, boolean, numeric, text) to authenticated;

-- =====================================================================
-- Teacher Role + Overnight Period Attendance Window Support
-- =====================================================================

do $$
begin
  if exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'app_role'
  ) then
    begin
      alter type public.app_role add value if not exists 'teacher';
    exception when others then
      null;
    end;
  end if;
end $$;

insert into public.role_permissions (role, display_name, description, is_system, permissions)
values (
  'teacher',
  'Teacher',
  'Teach assigned team/joint classes & take attendance on attendance-required sessions',
  true,
  '{
    "dashboard":{"view":true,"create":false,"edit":false,"delete":false,"export":false},
    "my_schedule":{"view":true,"create":false,"edit":false,"delete":false,"export":true},
    "students":{"view":true,"create":false,"edit":false,"delete":false,"export":false},
    "counter":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "divisions":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "attendance":{"view":true,"create":true,"edit":true,"delete":false,"export":true},
    "teams":{"view":true,"create":false,"edit":false,"delete":false,"export":false},
    "schedule":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "exams":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "campuses":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "dormitories":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "medical":{"view":true,"create":false,"edit":false,"delete":false,"export":false},
    "staff":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "reports":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "users":{"view":false,"create":false,"edit":false,"delete":false,"export":false},
    "logs":{"view":false,"create":false,"edit":false,"delete":false,"export":false}
  }'::jsonb
)
on conflict (role) do update
set display_name = excluded.display_name,
    description = excluded.description,
    is_system = true;

create or replace function public.can_mark_period_attendance(p_period_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.camp_periods cp
    join public.students s on s.id = p_student_id
    join public.profiles me on me.id = auth.uid() and me.active = true
    left join public.teams t on t.id = s.team_id
    where cp.id = p_period_id
      and coalesce(cp.attendance_required, true) = true
      and (cp.team_id is null or s.team_id = cp.team_id)
      and (
        me.role::text in ('super_admin', 'camp_director', 'camp_coordinator')
        or (
          (
            cp.teacher_id = auth.uid()
            or auth.uid() = any(coalesce(cp.teacher_ids, '{}'::uuid[]))
            or (cp.allow_team_mentor = true and t.mentor_id = auth.uid())
          )
          and (
            cp.enforce_time_window = false
            or (
              cp.end_time >= cp.start_time
              and (now() at time zone 'Asia/Kolkata')::date = cp.period_date
              and (now() at time zone 'Asia/Kolkata')::time >= cp.start_time
              and (now() at time zone 'Asia/Kolkata')::time <= cp.end_time
            )
            or (
              cp.end_time < cp.start_time
              and (
                (
                  (now() at time zone 'Asia/Kolkata')::date = cp.period_date
                  and (now() at time zone 'Asia/Kolkata')::time >= cp.start_time
                )
                or (
                  (now() at time zone 'Asia/Kolkata')::date = (cp.period_date + interval '1 day')::date
                  and (now() at time zone 'Asia/Kolkata')::time <= cp.end_time
                )
              )
            )
          )
        )
      )
  );
$$;


-- Exam Hall Benches, Seats & Classroom Layout Map Configuration
alter table public.exam_halls add column if not exists bench_count integer not null default 5;
alter table public.exam_halls add column if not exists seats_per_bench integer not null default 4;
alter table public.exam_halls add column if not exists benches_per_row integer not null default 2;
alter table public.exam_halls add column if not exists seating_rule text not null default 'one_per_team';

alter table public.students add column if not exists hall_bench_no integer;
alter table public.students add column if not exists hall_seat_pos integer;

-- Auto-assign both Dormitory Seat & Team when mark_student_arrival marks students arrived (Boys Camp only)
create or replace function public.mark_student_arrival(target_ids uuid[], is_arrived boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not (
    public.has_role(array['super_admin','camp_director','camp_coordinator','registration']::public.app_role[])
    or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.active = true and p.role not in ('divisional_head','sub_user'))
      and (public.has_module_access('attendance','edit') or public.has_module_access('students','edit'))
    )
  ) then
    raise exception 'Permission denied to update camp arrival status';
  end if;

  update public.students
  set
    arrived = is_arrived,
    arrived_at = case when is_arrived then coalesce(arrived_at, now()) else null end,
    arrived_by = case when is_arrived then auth.uid() else null end
  where id = any(target_ids)
    and upper(coalesce(gender, '')) <> 'FEMALE';

  if is_arrived then
    for v_id in
      select id from public.students
      where id = any(target_ids)
        and upper(coalesce(gender, '')) <> 'FEMALE'
      order by arrived_at asc nulls last, created_at asc
    loop
      perform public.auto_assign_dorm_seat(v_id);
      perform public.auto_assign_student_team(v_id);
    end loop;
  end if;
end;
$$;
grant execute on function public.mark_student_arrival(uuid[], boolean) to authenticated;

-- Ensure auto_assign_student_team also skips Female students (data collection only)
create or replace function public.auto_assign_student_team(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_team public.teams;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('team_auto_assign'));

  select * into v_student from public.students where id = p_student_id;
  if not found
    or v_student.team_id is not null
    or coalesce(v_student.archived, false)
    or upper(coalesce(v_student.gender, '')) = 'FEMALE' then
    return;
  end if;

  for v_team in
    select *
    from public.teams t
    where t.camp_id = coalesce(v_student.camp_id, public.default_camp_id())
      and coalesce(t.max_capacity, 20) > 0
    order by coalesce(t.display_order, 1) asc, t.code asc, t.created_at asc
  loop
    select count(*) into v_count
    from public.students s
    where s.team_id = v_team.id
      and coalesce(s.archived, false) = false;

    if v_count < coalesce(v_team.max_capacity, 20) then
      update public.students
      set team_id = v_team.id
      where id = p_student_id;
      return;
    end if;
  end loop;
end;
$$;

-- Sanitized cross-division and cross-zone aggregate overview (zero student PII)
create or replace function public.get_division_zone_overview()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with viewer as (
    select id from public.profiles where id = auth.uid() and active = true limit 1
  ),
  all_divs as (
    select distinct trim(name) as division from public.divisions where coalesce(trim(name), '') <> ''
    union
    select distinct trim(division) as division from public.division_zones where coalesce(trim(division), '') <> ''
    union
    select distinct trim(division) as division from public.students where coalesce(trim(division), '') <> ''
  ),
  div_heads as (
    select
      d.division,
      array_remove(array_agg(distinct p.full_name order by p.full_name), null) as heads
    from all_divs d
    left join public.divisions dv on lower(trim(dv.name)) = lower(d.division)
    left join public.profiles p on p.active = true and (
      p.id = any(coalesce(dv.head_ids, '{}'::uuid[]))
      or (p.role = 'divisional_head' and p.division is not null and lower(trim(p.division)) = lower(d.division))
    )
    group by d.division
  ),
  div_counts as (
    select
      coalesce(nullif(trim(division), ''), 'Unassigned') as division,
      count(*)::bigint as total
    from public.students
    group by 1
  ),
  all_zones as (
    select distinct trim(division) as division, trim(zone_name) as zone
    from public.division_zones
    where coalesce(trim(division), '') <> '' and coalesce(trim(zone_name), '') <> ''
    union
    select distinct coalesce(nullif(trim(division), ''), 'Unassigned') as division, trim(zone) as zone
    from public.students
    where coalesce(trim(zone), '') <> ''
    union
    select distinct coalesce(nullif(trim(division), ''), 'Unassigned') as division, trim(zone) as zone
    from public.profiles
    where active = true and role = 'sub_user' and coalesce(trim(zone), '') <> ''
  ),
  zone_heads as (
    select
      z.division,
      z.zone,
      array_remove(array_agg(distinct p.full_name order by p.full_name), null) as heads
    from all_zones z
    left join public.division_zones dz
      on lower(trim(dz.division)) = lower(z.division)
     and lower(trim(dz.zone_name)) = lower(z.zone)
    left join public.profiles p
      on p.active = true and (
        p.id = dz.head_id
        or p.id = any(coalesce(dz.head_ids, '{}'::uuid[]))
      )
    group by z.division, z.zone
  ),
  zone_counts as (
    select
      coalesce(nullif(trim(division), ''), 'Unassigned') as division,
      trim(zone) as zone,
      count(*)::bigint as total
    from public.students
    where coalesce(trim(zone), '') <> ''
    group by 1, 2
  )
  select case
    when exists (select 1 from viewer) then
      jsonb_build_object(
        'divisions', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'division', d.division,
              'heads', coalesce(dh.heads, '{}'::text[]),
              'total', coalesce(dc.total, 0),
              'zonesCount', (select count(*) from all_zones z where lower(z.division) = lower(d.division))
            )
            order by coalesce(dc.total, 0) desc, d.division asc
          )
          from all_divs d
          left join div_heads dh on lower(dh.division) = lower(d.division)
          left join div_counts dc on lower(dc.division) = lower(d.division)
        ), '[]'::jsonb),
        'zones', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'division', z.division,
              'zone', z.zone,
              'heads', coalesce(zh.heads, '{}'::text[]),
              'total', coalesce(zc.total, 0)
            )
            order by coalesce(zc.total, 0) desc, z.division asc, z.zone asc
          )
          from all_zones z
          left join zone_heads zh on lower(zh.division) = lower(z.division) and lower(zh.zone) = lower(z.zone)
          left join zone_counts zc on lower(zc.division) = lower(z.division) and lower(zc.zone) = lower(z.zone)
        ), '[]'::jsonb)
      )
    else jsonb_build_object('divisions', '[]'::jsonb, 'zones', '[]'::jsonb)
  end;
$$;
grant execute on function public.get_division_zone_overview() to authenticated;

-- Performance indexes for hot queries
create index if not exists students_archived_created_idx on public.students(archived, created_at desc);
create index if not exists students_division_zone_idx on public.students(division, zone);
create index if not exists students_team_idx on public.students(team_id);
create index if not exists students_gender_idx on public.students(gender);
create index if not exists attendance_session_idx on public.attendance_records(session_id);
create index if not exists attendance_marked_by_idx on public.attendance_records(marked_by);
create index if not exists announcements_title_idx on public.announcements(title);

-- Dual-Campus Separation: Boys Camp (INDUCCION-2026) & Girls Camp (INDUCCION-2026-GIRLS)
create or replace function public.default_girls_camp_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.camps where code = 'INDUCCION-2026-GIRLS' limit 1
$$;

-- Updated dorm & team auto-assign supporting separate Boys & Girls camps
create or replace function public.auto_assign_dorm_seat(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_dorm public.dormitories;
  v_idx integer;
  v_label text;
  v_gender text;
  v_target_camp uuid;
begin
  perform pg_advisory_xact_lock(hashtext('dorm_seat_assign'));

  select * into v_student from public.students where id = p_student_id;
  if not found or v_student.dormitory_id is not null then
    return;
  end if;

  v_gender := upper(coalesce(trim(v_student.gender), ''));
  v_target_camp := coalesce(
    v_student.camp_id,
    case when v_gender = 'FEMALE' then coalesce(public.default_girls_camp_id(), public.default_camp_id()) else public.default_camp_id() end
  );

  for v_dorm in
    select *
    from public.dormitories d
    where coalesce(d.camp_id, public.default_camp_id()) = v_target_camp
      and (
        (v_gender in ('MALE','FEMALE') and d.gender_scope = v_gender)
        or d.gender_scope = 'ALL'
      )
    order by
      case when v_gender in ('MALE','FEMALE') and d.gender_scope = v_gender then 0 else 1 end,
      d.display_order asc,
      d.created_at asc
  loop
    select gs into v_idx
    from generate_series(1, v_dorm.max_seats) as gs
    where not exists (
      select 1 from public.students s
      where s.dormitory_id = v_dorm.id
        and s.dorm_seat_index = gs
        and s.archived = false
    )
    order by gs asc
    limit 1;

    if v_idx is not null then
      v_label := public.resolve_dorm_seat_label(v_dorm, v_idx);
      update public.students
      set
        dormitory_id = v_dorm.id,
        dorm_seat_index = v_idx,
        dorm_seat_no = v_label
      where id = p_student_id;
      return;
    end if;
  end loop;
end;
$$;

create or replace function public.auto_assign_student_team(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_team public.teams;
  v_count integer;
  v_target_camp uuid;
begin
  perform pg_advisory_xact_lock(hashtext('team_auto_assign'));

  select * into v_student from public.students where id = p_student_id;
  if not found
    or v_student.team_id is not null
    or coalesce(v_student.archived, false) then
    return;
  end if;

  v_target_camp := coalesce(
    v_student.camp_id,
    case when upper(coalesce(v_student.gender, '')) = 'FEMALE'
      then coalesce(public.default_girls_camp_id(), public.default_camp_id())
      else public.default_camp_id()
    end
  );

  for v_team in
    select *
    from public.teams t
    where t.camp_id = v_target_camp
      and coalesce(t.max_capacity, 20) > 0
    order by coalesce(t.display_order, 1) asc, t.code asc, t.created_at asc
  loop
    select count(*) into v_count
    from public.students s
    where s.team_id = v_team.id
      and coalesce(s.archived, false) = false;

    if v_count < coalesce(v_team.max_capacity, 20) then
      update public.students
      set team_id = v_team.id
      where id = p_student_id;
      return;
    end if;
  end loop;
end;
$$;

-- Allow module-access & Girls Sub-Admin / Girls Principal management in RLS
drop policy if exists "admin manage camp_periods" on public.camp_periods;
create policy "admin manage camp_periods" on public.camp_periods
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','academic','girls_sub_admin']::public.app_role[]) or public.has_module_access('schedule','edit'))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','academic','girls_sub_admin']::public.app_role[]) or public.has_module_access('schedule','edit'));

drop policy if exists "admin manage dormitories" on public.dormitories;
create policy "admin manage dormitories" on public.dormitories
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation','girls_sub_admin']::public.app_role[]) or public.has_module_access('dormitories','edit'))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','accommodation','girls_sub_admin']::public.app_role[]) or public.has_module_access('dormitories','edit'));

drop policy if exists "coord manage announcements" on public.announcements;
create policy "coord manage announcements" on public.announcements
  for all to authenticated
  using (public.has_role(array['super_admin','camp_director','camp_coordinator','girls_sub_admin']::public.app_role[]) or public.has_module_access('schedule','edit') or public.has_module_access('users','edit'))
  with check (public.has_role(array['super_admin','camp_director','camp_coordinator','girls_sub_admin']::public.app_role[]) or public.has_module_access('schedule','edit') or public.has_module_access('users','edit'));

create or replace function public.can_read_profile(target_id uuid, target_parent uuid, target_div text)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active = true
      and (
        target_id = auth.uid()
        or p.role in ('super_admin','camp_director','camp_coordinator','volunteer_coordinator','joint_director','hr_assistant','hod_tma','girls_sub_admin')
        or public.has_module_access('users','view')
        or (
          p.role = 'divisional_head' and (
            target_parent = auth.uid()
            or (p.division is not null and target_div is not null and lower(trim(target_div)) = lower(trim(p.division)))
          )
        )
      )
  )
$$;
