-- Painel de campanhas: tudo fica no schema "rastreio", que não é exposto pela API pública do Supabase.
-- Só a Edge Function "rastreio" (conexão direta com o banco) lê e grava aqui.
create schema if not exists rastreio;
revoke all on schema rastreio from public, anon, authenticated;

create table rastreio.config (
  chave text primary key,
  valor text not null
);

create table rastreio.produtos (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,60}$'),
  nome text not null,
  plataforma text not null default '',
  apelidos text[] not null default '{}',   -- valores de src / utm_campaign / código do produto na plataforma
  campanhas text[] not null default '{}',  -- ids das campanhas no Google Ads
  ativo boolean not null default true,
  criado timestamptz not null default now()
);

-- Uma linha por visita. Sem IP, nome, e-mail ou outro dado pessoal direto.
create table rastreio.visitas (
  id uuid primary key,
  criada timestamptz not null default now(),
  produto text not null references rastreio.produtos(slug) on update cascade,
  do_google_ads boolean not null default false,
  gclid text,
  utm_source text, utm_campaign text, utm_term text,
  dispositivo text,
  clicou_em timestamptz,
  cliques int not null default 0
);
create index on rastreio.visitas (criada);
create index on rastreio.visitas (gclid) where gclid is not null;

create table rastreio.vendas (
  id bigint generated always as identity primary key,
  plataforma text not null,
  transacao text not null,
  criada timestamptz not null default now(),
  atualizada timestamptz not null default now(),
  produto text references rastreio.produtos(slug) on update cascade,
  produto_nome text,
  status text not null check (status in ('aprovada','pendente','cancelada','reembolsada')),
  status_original text,
  valor numeric(12,2),
  comissao numeric(12,2),
  moeda text not null default 'BRL',
  src text, gclid text,
  unique (plataforma, transacao)
);
create index on rastreio.vendas (criada);

-- Últimos avisos recebidos das plataformas, sem os dados do comprador, para conferência.
create table rastreio.avisos (
  id bigint generated always as identity primary key,
  recebido timestamptz not null default now(),
  plataforma text not null,
  resultado text not null,
  conteudo jsonb
);

create table rastreio.ads (
  dia date not null,
  campanha_id text not null,
  campanha text not null,
  situacao text,
  impressoes int not null, cliques int not null,
  custo numeric(12,2) not null, conversoes numeric(12,2) not null,
  primary key (dia, campanha_id)
);

create table rastreio.ads_termos (
  dia date not null,
  campanha_id text not null,
  termo text not null,
  impressoes int not null, cliques int not null,
  custo numeric(12,2) not null, conversoes numeric(12,2) not null,
  primary key (dia, campanha_id, termo)
);

alter table rastreio.config enable row level security;
alter table rastreio.produtos enable row level security;
alter table rastreio.visitas enable row level security;
alter table rastreio.vendas enable row level security;
alter table rastreio.avisos enable row level security;
alter table rastreio.ads enable row level security;
alter table rastreio.ads_termos enable row level security;

insert into rastreio.produtos (slug, nome, plataforma, apelidos, campanhas, ativo) values
  ('revera', 'Revera Caps', 'Braip', '{google-revera,revera,prorg6n7}', '{24664858558}', true),
  ('academia-de-portugues', 'Academia de Português', 'Hotmart', '{google-academia-portugues,academia-portugues,2930627}', '{24679576795}', true),
  ('zenfit', 'ZenFIT', 'Braip', '{google-zenfit,zenfit,prodzxk5}', '{24653818952}', true);
