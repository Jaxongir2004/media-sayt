-- Yangilanish: Supabase SQL Editor'da BIR MARTA ishga tushiring (schema.sql dan keyin)

-- 1) test urinishlari
create table runs(
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id) on delete cascade,
  topic_num int not null references topics(num),
  kind text not null check (kind in ('main','confirm','practice')),
  qids int[] not null,
  perms jsonb not null,
  idx int not null default 0,
  correct int not null default 0,
  asked_at timestamptz,
  total_ms int not null default 0,
  finished boolean not null default false,
  passed boolean,
  created_at timestamptz not null default now()
);
alter table runs enable row level security;
insert into settings values ('test_size','10') on conflict (key) do nothing;

-- 2) mavzu materiallari (maruza matni va prezentatsiya havolasi)
create table materials(
  topic_num int primary key references topics(num),
  lecture text not null default '',
  slides_url text,
  updated_at timestamptz not null default now()
);
alter table materials enable row level security;
alter table progress add column read_started timestamptz;

-- 3) duellar
create table duels(
  id bigint generated always as identity primary key,
  a_id bigint not null references students(id) on delete cascade,
  b_id bigint not null references students(id) on delete cascade,
  qids int[] not null,
  perms jsonb not null,
  status text not null default 'running' check (status in ('running','finished','cancelled')),
  a_idx int not null default 0,
  b_idx int not null default 0,
  a_ans jsonb not null default '[]',
  b_ans jsonb not null default '[]',
  a_asked timestamptz,
  b_asked timestamptz,
  winner text,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
alter table duels enable row level security;
