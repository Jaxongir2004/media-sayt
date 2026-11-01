-- Media va axborot savodxonligi: test platformasi, 1-bosqich
create table settings(key text primary key, value text not null);
insert into settings values ('question_seconds','15'),('break_minutes','10'),('confirm_runs','2'),('nick_days','3'),('reading_seconds','60');

create table students(
  id bigint generated always as identity primary key,
  first_name text not null,
  last_name text not null default '',
  login text unique not null,
  pass_hash text not null,
  nickname text unique check (char_length(nickname) between 1 and 15),
  nick_changed_at timestamptz,
  nick_locked boolean not null default false,
  hidden boolean not null default false,
  is_blocked boolean not null default false,
  break_until timestamptz,
  created_at timestamptz not null default now()
);

create table topics(num int primary key, title text not null, published boolean not null default false);

create table questions(
  id bigint generated always as identity primary key,
  topic_num int not null references topics(num),
  body text not null,
  opt_a text not null, opt_b text not null, opt_c text not null, opt_d text not null,
  correct smallint not null check (correct between 1 and 4),
  archived boolean not null default false
);

create table progress(
  student_id bigint references students(id) on delete cascade,
  topic_num int references topics(num),
  read_at timestamptz,
  passes int not null default 0,
  mastered boolean not null default false,
  primary key (student_id, topic_num)
);

create table attempts(
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id) on delete cascade,
  topic_num int not null references topics(num),
  kind text not null check (kind in ('main','confirm','practice')),
  correct int not null, total int not null, total_ms int not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);

create table messages(
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id) on delete cascade,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table adjustments(
  id bigint generated always as identity primary key,
  student_id bigint not null references students(id) on delete cascade,
  points int not null, reason text not null,
  created_at timestamptz not null default now()
);

-- Brauzer bazaga to'g'ridan-to'g'ri kira olmasin: faqat server funksiyalari (service_role) kiradi
alter table settings enable row level security;
alter table students enable row level security;
alter table topics enable row level security;
alter table questions enable row level security;
alter table progress enable row level security;
alter table attempts enable row level security;
alter table messages enable row level security;
alter table adjustments enable row level security;

insert into topics(num,title) values
(1,'Kompyuterning asosiy qurilmalari va ularning vazifalari'),
(2,'Media turlari va ularning asosiy vazifalari'),
(3,'Media va axborot savodxonligi tushunchasi va uning amaliy ahamiyati'),
(4,'Axborot izlash usullari va qidiruv vositalari'),
(5,'Internet qidiruv tizimlaridan foydalanib axborot izlash'),
(6,'Media kontentning ishonchliligini amaliy tekshirish'),
(7,'Ishonchli va ishonchsiz axborotning asosiy belgilari'),
(8,'Ishonchli va ishonchsiz axborotni amaliy misollar orqali farqlash'),
(9,'Ishonchli axborot manbalarini tanlash va ulardan foydalanish'),
(10,'Media xabarlarning maqsadi va auditoriyasini aniqlash'),
(11,'Turli media xabarlarning maqsadini amaliy tahlil qilish'),
(12,'Manipulyativ va noto‘g‘ri axborotni aniqlash va tahlil qilish'),
(13,'Media kontentni tanqidiy tahlil qilish mezonlari'),
(14,'Oddiy media kontent yaratish'),
(15,'Matn, rasm va video kontentlarni yaratish vositalari'),
(16,'Matn, rasm va video elementlaridan foydalanib media material yaratish'),
(17,'Axborotni taqdimot va vizual materiallar orqali samarali ifodalash'),
(18,'Axborotdan foydalanishda axloqiy va huquqiy talablarni amalda qo‘llash'),
(19,'Mualliflik huquqi va plagiat tushunchalari'),
(20,'Media va axborotdan mas’uliyatli va xavfsiz foydalanish qoidalari');
