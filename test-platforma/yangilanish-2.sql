-- Taklif/shikoyatlarga javob yozish uchun (Supabase SQL Editor'da BIR MARTA ishga tushiring)
alter table messages add column reply text;
alter table messages add column replied_at timestamptz;
alter table messages add column reply_seen boolean not null default false;
