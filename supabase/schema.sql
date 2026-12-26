-- Jalankan di Supabase SQL Editor bila ingin data MZ bersama antar pengguna.
create table if not exists majelis (
  id bigint generated always as identity primary key,
  user_id uuid unique, name text not null, region text not null,
  address text default '', wirid_days jsonb default '[]', wirid_time text default '',
  description text default '', contact text default '',
  iqomah_minutes int default 10, running_text text default '', jumat_info text default '',
  updated_at timestamptz default now());
create table if not exists agenda (
  id bigint generated always as identity primary key,
  kind text check (kind in ('itikaf','pelatihan')), title text not null,
  date text not null, time text default '', place text default '', description text default '');
create table if not exists ndy (id int primary key, title text not null, body text default '');
alter table majelis enable row level security;
alter table agenda enable row level security;
alter table ndy enable row level security;
create policy "baca publik" on majelis for select using (true);
create policy "baca publik" on agenda for select using (true);
create policy "baca publik" on ndy for select using (true);
