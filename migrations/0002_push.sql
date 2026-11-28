create table if not exists push_bridge (
  id integer primary key,
  token text not null,
  chat_id text not null,
  pair text not null default 'USDJPY',
  timeframe text not null default 'H1',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists push_sent (
  fingerprint text primary key,
  sent_at timestamptz not null default now()
);

create table if not exists push_log (
  id serial primary key,
  created_at timestamptz not null default now(),
  pair text not null,
  headline text not null,
  status text not null,
  detail text
);
