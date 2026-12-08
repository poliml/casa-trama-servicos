-- Agenda de coletas, entregas e home test com limite de tempo dos carros.
--
-- Cada carro tem um tempo por turno (manhã e tarde). Uma visita só entra se o
-- turno do carro, com ela, couber nesse tempo: visitas + estrada, saindo da
-- base e voltando. Sem API de mapa: a estrada vem da região de cada parada
-- (tempo da base até a região, cadastrado pelo administrador). A conta é feita aqui, numa reserva só (reservar_visita),
-- então dois vendedores não conseguem pegar a mesma vaga. O app faz a mesma
-- conta (src/domain/agenda.ts) só para mostrar as vagas antes de marcar.
-- Só o administrador e o responsável da loja podem encaixar além do limite.

create type tipo_visita as enum ('coleta', 'entrega', 'home_test');
create type turno as enum ('manha', 'tarde');
create type situacao_visita as enum ('marcada', 'feita', 'ausente', 'cancelada');

-- Uma linha só: base dos carros e tempos padrão.
create table logistica_config (
  id             boolean primary key default true check (id),
  base_end       text not null default '',
  min_coleta     int not null default 20 check (min_coleta > 0),
  min_entrega    int not null default 20 check (min_entrega > 0),
  min_home_test  int not null default 60 check (min_home_test > 0),
  min_mesma_regiao int not null default 10 check (min_mesma_regiao >= 0),  -- entre paradas da mesma região
  min_sem_regiao   int not null default 25 check (min_sem_regiao >= 0),    -- de/para parada sem região
  inicio_manha   text not null default '08:00',
  inicio_tarde   text not null default '13:30'
);
insert into logistica_config default values;

create table carros (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null,
  motorista_id uuid references profiles (id) on delete set null,
  min_manha    int not null default 240 check (min_manha > 0),
  min_tarde    int not null default 240 check (min_tarde > 0),
  ativo        boolean not null default true
);
insert into carros (nome) values ('Carro 1'), ('Carro 2');

-- Regiões de bairros com o tempo de carro da base até lá.
create table regioes (
  id       uuid primary key default gen_random_uuid(),
  nome     text not null,
  min_base int not null check (min_base > 0),
  ativo    boolean not null default true
);

-- O id vem do aparelho: reenviar a mesma reserva não marca duas vezes.
create table visitas (
  id              uuid primary key,
  tipo            tipo_visita not null,
  pedido_id       uuid references pedidos (id) on delete set null,
  loja_id         text not null references lojas (id),
  cliente_nome    text not null,
  cliente_tel     text not null default '',
  endereco        text not null,
  regiao_id       uuid references regioes (id) on delete set null,
  data            date not null,
  turno           turno not null,
  carro_id        uuid not null references carros (id),
  duracao_min     int not null check (duracao_min > 0),
  situacao        situacao_visita not null default 'marcada',
  obs             text not null default '',
  encaixe_motivo  text,
  criado_por      uuid references profiles (id) default auth.uid(),
  criado_por_nome text not null default '',
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
create index on visitas (data, turno, carro_id);
create index on visitas (pedido_id);

alter table logistica_config enable row level security;
alter table carros enable row level security;
alter table regioes enable row level security;
alter table visitas enable row level security;

-- Todos da equipe veem a agenda inteira (para enxergar as vagas); só o administrador
-- configura base e carros. Visitas só entram e mudam pelas funções abaixo.
create policy logistica_ler on logistica_config for select to authenticated using (privado.ativo());
create policy logistica_admin on logistica_config for update to authenticated using (privado.eh_admin()) with check (privado.eh_admin());
create policy carros_ler on carros for select to authenticated using (privado.ativo());
create policy carros_admin on carros for all to authenticated using (privado.eh_admin()) with check (privado.eh_admin());
create policy regioes_ler on regioes for select to authenticated using (privado.ativo());
create policy regioes_admin on regioes for all to authenticated using (privado.eh_admin()) with check (privado.eh_admin());
create policy visitas_ler on visitas for select to authenticated using (privado.ativo());

-- Minutos de estrada entre dois pontos. a/b = região (null = sem região);
-- base = true quando o ponto é a base. Igual a perna() em src/domain/agenda.ts.
create function privado.perna(a uuid, a_base boolean, b uuid, b_base boolean, cfg logistica_config) returns numeric
language plpgsql stable security definer set search_path = public, privado as $$
declare
  ma int; mb int;
begin
  if a_base and b_base then return 0; end if;
  if not a_base then select min_base into ma from regioes where id = a; end if;
  if not b_base then select min_base into mb from regioes where id = b; end if;
  if a_base then return coalesce(mb, cfg.min_sem_regiao); end if;
  if b_base then return coalesce(ma, cfg.min_sem_regiao); end if;
  if ma is null or mb is null then return cfg.min_sem_regiao; end if;
  if a = b then return cfg.min_mesma_regiao; end if;
  return greatest(ma, mb);
end
$$;

-- Tempo do turno de um carro (visitas + estrada, ida e volta), pelo vizinho mais
-- próximo, com as visitas na ordem do id e a visita nova (se houver) por último.
create function privado.tempo_turno(p_carro uuid, p_data date, p_turno turno, p_regiao uuid, p_dur int) returns numeric
language plpgsql stable security definer set search_path = public, privado as $$
declare
  cfg logistica_config;
  regs uuid[]; durs int[];
  usado boolean[];
  n int; i int; k int; melhor int; menor numeric; d numeric;
  total numeric := 0;
  atual uuid; na_base boolean := true;
begin
  select * into cfg from logistica_config limit 1;
  select coalesce(array_agg(v.regiao_id order by v.id), '{}'), coalesce(array_agg(v.duracao_min order by v.id), '{}')
    into regs, durs
    from visitas v where v.carro_id = p_carro and v.data = p_data and v.turno = p_turno and v.situacao <> 'cancelada';
  if p_dur is not null then
    regs := regs || p_regiao; durs := durs || p_dur;
  end if;
  n := coalesce(array_length(durs, 1), 0);
  if n = 0 then return 0; end if;
  usado := array_fill(false, array[n]);
  for k in 1..n loop
    melhor := null;
    for i in 1..n loop
      if not usado[i] then
        d := privado.perna(atual, na_base, regs[i], false, cfg);
        if melhor is null or d < menor then melhor := i; menor := d; end if;
      end if;
    end loop;
    usado[melhor] := true;
    total := total + menor + durs[melhor];
    atual := regs[melhor]; na_base := false;
  end loop;
  return total + privado.perna(atual, false, null, true, cfg);
end
$$;

-- Marca uma visita no carro com mais folga no turno. Devolve o carro escolhido.
-- encaixe (motivo): só administrador e responsável; passa por cima do limite.
create function reservar_visita(v jsonb, encaixe text default null) returns uuid
language plpgsql volatile security definer set search_path = public, privado as $$
declare
  r papel := privado.meu_papel();
  existente visitas;
  cfg logistica_config;
  p pedidos;
  loja text;
  vid uuid := (v->>'id')::uuid;
  vtipo tipo_visita := (v->>'tipo')::tipo_visita;
  vdata date := (v->>'data')::date;
  vturno turno := (v->>'turno')::turno;
  vregiao uuid := nullif(v->>'regiao_id', '')::uuid;
  dur int;
  c record;
  uso numeric; cap int;
  escolhido uuid; folga numeric; usoEscolhido numeric; capEscolhido int;
  pode_encaixar boolean := encaixe is not null and btrim(encaixe) <> '' and r in ('admin', 'resp');
begin
  if r is null or not privado.ativo() or r = 'mot' then
    raise exception 'Sem permissão para marcar visitas';
  end if;
  select * into existente from visitas where id = vid;
  if found then return existente.carro_id; end if;   -- reenvio da mesma reserva
  if vdata < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Essa data já passou';
  end if;
  if coalesce(btrim(v->>'endereco'), '') = '' or coalesce(btrim(v->>'cliente_nome'), '') = '' then
    raise exception 'Informe o cliente e o endereço';
  end if;
  select * into cfg from logistica_config limit 1;
  dur := case vtipo when 'coleta' then cfg.min_coleta when 'entrega' then cfg.min_entrega else cfg.min_home_test end;

  if v->>'pedido_id' is not null then
    select * into p from pedidos where id = (v->>'pedido_id')::uuid;
    if not found or not privado.ve_pedido(p) then raise exception 'Pedido não encontrado'; end if;
    loja := p.loja_id;
  else
    loja := case when r = 'admin' then v->>'loja_id' else privado.minha_loja() end;
  end if;
  if loja is null then raise exception 'Escolha a loja da visita'; end if;
  if r <> 'admin' and loja is distinct from privado.minha_loja() then
    raise exception 'Só dá para marcar visitas da sua loja';
  end if;

  -- uma reserva por vez em cada turno: duas pessoas não pegam a mesma vaga
  perform pg_advisory_xact_lock(hashtext('agenda:' || vdata::text || ':' || vturno::text));

  for c in select * from carros where ativo order by nome, id loop
    cap := case vturno when 'manha' then c.min_manha else c.min_tarde end;
    uso := privado.tempo_turno(c.id, vdata, vturno, vregiao, dur);
    if (uso <= cap or pode_encaixar) and (escolhido is null or uso / cap < folga) then
      escolhido := c.id; folga := uso / cap; usoEscolhido := uso; capEscolhido := cap;
    end if;
  end loop;
  if escolhido is null then
    raise exception 'Turno lotado: nenhum carro tem tempo livre para esta visita';
  end if;

  insert into visitas (id, tipo, pedido_id, loja_id, cliente_nome, cliente_tel, endereco, regiao_id, data, turno, carro_id, duracao_min, obs, encaixe_motivo, criado_por, criado_por_nome)
  values (vid, vtipo, (v->>'pedido_id')::uuid, loja, btrim(v->>'cliente_nome'), coalesce(v->>'cliente_tel', ''), btrim(v->>'endereco'), vregiao, vdata, vturno, escolhido, dur,
          coalesce(v->>'obs', ''), case when usoEscolhido > capEscolhido then btrim(encaixe) end, auth.uid(),
          coalesce((select nome from profiles where id = auth.uid()), ''));
  return escolhido;
end
$$;

-- Muda a situação de uma visita: feita ou cliente ausente (motorista, funcionário
-- e responsável da loja, administrador) ou cancelada (também quem marcou e o
-- vendedor do pedido). Cancelar devolve o tempo ao turno.
create function mudar_visita(vid uuid, nova situacao_visita, nota text default '') returns void
language plpgsql volatile security definer set search_path = public, privado as $$
declare
  r papel := privado.meu_papel();
  vi visitas;
  mesma_loja boolean;
  do_pedido boolean;
begin
  select * into vi from visitas where id = vid;
  if not found then raise exception 'Visita não encontrada'; end if;
  if r is null or not privado.ativo() then raise exception 'Sem permissão'; end if;
  mesma_loja := vi.loja_id = privado.minha_loja();
  do_pedido := vi.pedido_id is not null and exists (select 1 from pedidos where id = vi.pedido_id and vendedor_id = auth.uid());
  if not (r = 'admin' or (r = 'resp' and mesma_loja) or r = 'mot' or (r = 'func' and mesma_loja)
          or (nova = 'cancelada' and r = 'vend' and (vi.criado_por = auth.uid() or do_pedido))) then
    raise exception 'Sem permissão para mudar esta visita';
  end if;
  update visitas set situacao = nova, atualizado_em = now(),
    obs = case when coalesce(btrim(nota), '') = '' then obs
               else concat_ws(E'\n', nullif(obs, ''), coalesce((select nome from profiles where id = auth.uid()), '') || ': ' || btrim(nota)) end
  where id = vid;
end
$$;

revoke execute on function privado.perna(uuid, boolean, uuid, boolean, logistica_config), privado.tempo_turno(uuid, date, turno, uuid, int) from public;
-- no Supabase as funções novas também ganham permissão direta para anon: tira
revoke execute on function reservar_visita(jsonb, text), mudar_visita(uuid, situacao_visita, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function reservar_visita(jsonb, text), mudar_visita(uuid, situacao_visita, text) from anon;
  end if;
end $$;
grant execute on function reservar_visita(jsonb, text), mudar_visita(uuid, situacao_visita, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table logistica_config, carros, regioes, visitas;
  end if;
end
$$;
