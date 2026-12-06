-- Casa Trama · Serviços
-- Banco de dados do app: lojas, cadastros com aprovação, empresas prestadoras,
-- pedidos, itens, histórico de etapas, fotos e follow-ups de atraso.
--
-- Rode este arquivo uma vez no SQL Editor do Supabase (ou com `supabase db push`).
-- Todas as tabelas usam RLS: cada pessoa só lê e grava o que o seu papel permite.


-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type papel as enum ('admin', 'resp', 'vend', 'func', 'mot');
create type status_cadastro as enum ('pendente', 'ativo', 'recusado');
create type categoria as enum ('tapete', 'estofado', 'movel', 'outro');
create type etapa as enum ('retirada', 'enviado', 'servico', 'pronto', 'recebido', 'entregue', 'cancelado');
create type logistica as enum ('loja', 'motorista');

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table lojas (
  id    text primary key,
  nome  text not null,
  curto text not null
);

create table profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text not null,
  email         text not null default '',
  papel         papel not null default 'vend',
  loja_id       text references lojas (id),
  status        status_cadastro not null default 'pendente',
  criado_em     timestamptz not null default now()
);

create table servicos (
  id        text primary key,
  nome      text not null,
  categoria categoria not null default 'outro'
);

create table empresas (
  id       uuid primary key default gen_random_uuid(),
  nome     text not null,
  telefone text not null default '',
  interna  boolean not null default false,  -- serviço feito pela equipe da própria loja
  lojas    text[] not null default '{}'     -- lojas atendidas
);

-- Serviços que cada empresa faz, com o prazo combinado
create table ofertas (
  empresa_id uuid not null references empresas (id) on delete cascade,
  servico_id text not null references servicos (id) on delete cascade,
  dias       int not null check (dias > 0),
  dias_uteis boolean not null default false,
  tipos      text[] not null default '{}',  -- tipos de tapete aceitos (vazio = todos)
  primary key (empresa_id, servico_id)
);

-- Os ids de pedidos, itens e eventos são gerados no aparelho (uuid), para que
-- registros feitos sem internet possam ser enviados depois sem duplicar.
create table pedidos (
  id          uuid primary key,
  numero      text not null,
  loja_id     text not null references lojas (id),
  vendedor_id uuid not null references profiles (id),
  cliente_nome text not null,
  cliente_tel  text not null,
  cliente_end  text not null default '',
  logistica   logistica not null default 'loja',
  criado_por  uuid references profiles (id) default auth.uid(),
  criado_em   timestamptz not null default now(),
  unique (loja_id, numero)
);

create table itens (
  id          uuid primary key,
  pedido_id   uuid not null references pedidos (id) on delete cascade,
  servico_id  text not null references servicos (id),
  tipo        text not null default '',
  lacre       text not null default '',
  descricao   text not null,
  empresa_id  uuid references empresas (id) on delete set null,
  prestador   text not null,                -- nome guardado no pedido, mesmo se a empresa mudar
  interno     boolean not null default false,
  prazo_dias  int not null check (prazo_dias > 0),
  prazo_uteis boolean not null default false,
  etapa       etapa not null,               -- calculada a partir do histórico (gatilho abaixo)
  etapa_em    timestamptz not null default now(),
  criado_em   timestamptz not null default now()
);

-- Histórico de etapas: cada mudança é um registro novo e nunca é apagada.
create table item_eventos (
  id       uuid primary key,
  item_id  uuid not null references itens (id) on delete cascade,
  etapa    etapa not null,
  em       timestamptz not null default now(),  -- hora no aparelho em que aconteceu
  por_nome text not null,
  por_id   uuid references profiles (id) default auth.uid()
);

create table item_fotos (
  id        uuid primary key,
  item_id   uuid not null references itens (id) on delete cascade,
  caminho   text not null,                 -- caminho no bucket "fotos" do Storage
  criado_em timestamptz not null default now()
);

-- Contato com a empresa sobre um atraso. O novo prazo prometido aparece no item,
-- mas os indicadores continuam medindo o atraso pelo prazo original.
create table followups (
  id         uuid primary key,
  item_id    uuid not null references itens (id) on delete cascade,
  data       date not null,
  por_nome   text not null,
  por_id     uuid references profiles (id) default auth.uid(),
  motivo     text not null,
  obs        text not null default '',
  novo_prazo date,
  criado_em  timestamptz not null default now(),
  check (novo_prazo is null or novo_prazo >= data)
);

create table avisos_lidos (
  user_id uuid not null default auth.uid() references profiles (id) on delete cascade,
  chave   text not null,
  lido_em timestamptz not null default now(),
  primary key (user_id, chave)
);

create index on pedidos (loja_id);
create index on pedidos (vendedor_id);
create index on itens (pedido_id);
create index on item_eventos (item_id, em);
create index on item_fotos (item_id);
create index on followups (item_id);

-- ---------------------------------------------------------------------------
-- Funções de apoio às regras de acesso
-- ---------------------------------------------------------------------------
create function meu_papel() returns papel
language sql stable security definer set search_path = public as $$
  select papel from profiles where id = auth.uid() and status = 'ativo'
$$;

create function minha_loja() returns text
language sql stable security definer set search_path = public as $$
  select loja_id from profiles where id = auth.uid() and status = 'ativo'
$$;

create function ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'ativo')
$$;

create function eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(meu_papel() = 'admin', false)
$$;

-- Quem pode ver um pedido
create function ve_pedido(p pedidos) returns boolean
language sql stable security definer set search_path = public as $$
  select case meu_papel()
    when 'admin' then true
    when 'mot'   then p.logistica = 'motorista'
    when 'vend'  then p.vendedor_id = auth.uid()
    when 'resp'  then p.loja_id = minha_loja()
    when 'func'  then p.loja_id = minha_loja()
    else false
  end
$$;

create function ve_item(item uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from itens i join pedidos p on p.id = i.pedido_id
    where i.id = item and ve_pedido(p)
  )
$$;

-- Quem pode registrar cada etapa. Não exige uma ordem exata: assim, mudanças
-- feitas sem internet por duas pessoas entram as duas no histórico.
create function pode_registrar_etapa(item uuid, alvo etapa) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  p pedidos;
  r papel := meu_papel();
  mesma_loja boolean;
begin
  select pe.* into p from itens i join pedidos pe on pe.id = i.pedido_id where i.id = item;
  if not found or r is null or not ve_pedido(p) then
    return false;
  end if;
  mesma_loja := p.loja_id = minha_loja();
  if r = 'admin' then
    return true;
  end if;
  if alvo = 'cancelado' then
    return (r = 'resp' and mesma_loja) or (r = 'vend' and p.vendedor_id = auth.uid());
  end if;
  if alvo = 'entregue' then
    return (r = 'resp' and mesma_loja)
        or (p.logistica = 'motorista' and r = 'mot')
        or (p.logistica = 'loja' and r = 'vend' and p.vendedor_id = auth.uid());
  end if;
  if r = 'mot' then
    -- o motorista confirma a retirada, o que leva o item para a etapa seguinte
    return p.logistica = 'motorista' and alvo in ('enviado', 'servico');
  end if;
  return mesma_loja;
end
$$;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------

-- Cria o perfil (pendente) quando alguém se cadastra pelo app
create function novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pedido papel := coalesce(nullif(new.raw_user_meta_data ->> 'papel', ''), 'vend')::papel;
begin
  if pedido = 'admin' then
    pedido := 'vend';  -- ninguém se cadastra como administrador
  end if;
  insert into profiles (id, nome, email, papel, loja_id)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    pedido,
    nullif(new.raw_user_meta_data ->> 'loja_id', '')
  );
  return new;
end
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function novo_usuario();

-- Impede que a pessoa mude o próprio papel, loja ou status
create function protege_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin()
     and coalesce(current_setting('app.decidindo_cadastro', true), '') <> 'sim'
     and (new.papel is distinct from old.papel
          or new.loja_id is distinct from old.loja_id
          or new.status is distinct from old.status
          or new.email is distinct from old.email) then
    raise exception 'Só o administrador muda papel, loja ou status.';
  end if;
  return new;
end
$$;

create trigger protege_perfil
  before update on profiles
  for each row execute function protege_perfil();

-- A etapa atual do item vem do histórico: a mais recente pelo horário em que
-- aconteceu. Um cancelamento vale sempre.
create function atualiza_etapa() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e item_eventos;
begin
  select * into e from item_eventos
   where item_id = new.item_id
   order by (etapa = 'cancelado') desc, em desc, id desc
   limit 1;
  update itens set etapa = e.etapa, etapa_em = e.em where id = new.item_id;
  return new;
end
$$;

create trigger atualiza_etapa
  after insert on item_eventos
  for each row execute function atualiza_etapa();

-- ---------------------------------------------------------------------------
-- Aprovação de cadastros (administrador ou responsável da loja)
-- ---------------------------------------------------------------------------
create function decidir_cadastro(alvo uuid, aprovar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  u profiles;
begin
  select * into u from profiles where id = alvo;
  if not found then
    raise exception 'Cadastro não encontrado.';
  end if;
  if not (eh_admin() or (meu_papel() = 'resp' and u.loja_id = minha_loja() and u.papel <> 'resp')) then
    raise exception 'Você não pode aprovar este cadastro.';
  end if;
  perform set_config('app.decidindo_cadastro', 'sim', true);
  update profiles set status = case when aprovar then 'ativo' else 'recusado' end::status_cadastro where id = alvo;
end
$$;

-- O administrador muda papel e loja de uma pessoa
create function definir_papel(alvo uuid, novo_papel papel, nova_loja text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then
    raise exception 'Só o administrador muda papéis.';
  end if;
  update profiles set papel = novo_papel, loja_id = nova_loja where id = alvo;
end
$$;

-- ---------------------------------------------------------------------------
-- Regras de acesso (RLS)
-- ---------------------------------------------------------------------------
alter table lojas        enable row level security;
alter table profiles     enable row level security;
alter table servicos     enable row level security;
alter table empresas     enable row level security;
alter table ofertas      enable row level security;
alter table pedidos      enable row level security;
alter table itens        enable row level security;
alter table item_eventos enable row level security;
alter table item_fotos   enable row level security;
alter table followups    enable row level security;
alter table avisos_lidos enable row level security;

-- Lojas: a tela de cadastro precisa da lista antes do login
create policy lojas_ler on lojas for select to anon, authenticated using (true);
create policy lojas_admin on lojas for all to authenticated using (eh_admin()) with check (eh_admin());

-- Perfis
create policy perfis_ler on profiles for select to authenticated using (
  id = auth.uid()
  or (ativo() and (status = 'ativo' or eh_admin() or (meu_papel() = 'resp' and loja_id = minha_loja())))
);
create policy perfis_editar_nome on profiles for update to authenticated
  using (id = auth.uid() or eh_admin()) with check (id = auth.uid() or eh_admin());

-- Catálogo de serviços e empresas: todos leem, o administrador edita
create policy servicos_ler on servicos for select to authenticated using (ativo());
create policy servicos_admin on servicos for all to authenticated using (eh_admin()) with check (eh_admin());
create policy empresas_ler on empresas for select to authenticated using (ativo());
create policy empresas_admin on empresas for all to authenticated using (eh_admin()) with check (eh_admin());
create policy ofertas_ler on ofertas for select to authenticated using (ativo());
create policy ofertas_admin on ofertas for all to authenticated using (eh_admin()) with check (eh_admin());

-- Pedidos
create policy pedidos_ler on pedidos for select to authenticated using (ve_pedido(pedidos));
create policy pedidos_criar on pedidos for insert to authenticated with check (
  ativo() and meu_papel() <> 'mot'
  and (eh_admin() or loja_id = minha_loja())
  and (meu_papel() <> 'vend' or vendedor_id = auth.uid())
);

-- Itens
create policy itens_ler on itens for select to authenticated using (
  exists (select 1 from pedidos p where p.id = pedido_id and ve_pedido(p))
);
create policy itens_criar on itens for insert to authenticated with check (
  meu_papel() <> 'mot' and exists (select 1 from pedidos p where p.id = pedido_id and ve_pedido(p))
);

-- Histórico de etapas
create policy eventos_ler on item_eventos for select to authenticated using (ve_item(item_id));
create policy eventos_criar on item_eventos for insert to authenticated with check (
  pode_registrar_etapa(item_id, etapa) and por_id = auth.uid()
);

-- Fotos
create policy fotos_ler on item_fotos for select to authenticated using (ve_item(item_id));
create policy fotos_criar on item_fotos for insert to authenticated with check (ve_item(item_id));

-- Follow-ups: o vendedor do pedido registra; quem vê o item lê
create policy followups_ler on followups for select to authenticated using (ve_item(item_id));
create policy followups_criar on followups for insert to authenticated with check (
  por_id = auth.uid()
  and exists (
    select 1 from itens i join pedidos p on p.id = i.pedido_id
    where i.id = item_id and p.vendedor_id = auth.uid()
  )
);

-- Avisos lidos: cada um cuida dos seus
create policy lidos_proprios on avisos_lidos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- As funções ficam fechadas para visitantes; só quem está logado usa as que precisa
revoke execute on all functions in schema public from public, anon;
grant execute on function meu_papel(), minha_loja(), ativo(), eh_admin(), ve_pedido(pedidos), ve_item(uuid),
  pode_registrar_etapa(uuid, etapa), decidir_cadastro(uuid, boolean), definir_papel(uuid, papel, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage (fotos) e tempo real: só existem dentro do Supabase
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false)
    on conflict (id) do nothing;
    create policy fotos_storage_ler on storage.objects for select to authenticated
      using (bucket_id = 'fotos' and public.ativo());
    create policy fotos_storage_enviar on storage.objects for insert to authenticated
      with check (bucket_id = 'fotos' and public.ativo());
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      profiles, empresas, ofertas, servicos, pedidos, itens, item_eventos, item_fotos, followups;
  end if;
end
$$;
