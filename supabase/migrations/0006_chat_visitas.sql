-- Conversa por visita da agenda: quem marcou a visita, o motorista do carro e a
-- equipe da loja falam ali (texto, foto e respostas prontas). Cada pessoa guarda
-- até quando leu cada conversa, para o aviso de não lidas.

create table mensagens (
  id          uuid primary key,                      -- vem do aparelho: reenviar não duplica
  visita_id   uuid not null references visitas (id) on delete cascade,
  autor_id    uuid not null references profiles (id) default auth.uid(),
  autor_nome  text not null default '',
  texto       text not null default '' check (length(texto) <= 2000),
  foto_caminho text,
  rapida      boolean not null default false,
  criado_em   timestamptz not null default now(),
  check (btrim(texto) <> '' or foto_caminho is not null)
);
create index on mensagens (visita_id, criado_em);

create table conversas_lidas (
  user_id   uuid not null references profiles (id) on delete cascade default auth.uid(),
  visita_id uuid not null references visitas (id) on delete cascade,
  lido_em   timestamptz not null default now(),
  primary key (user_id, visita_id)
);

-- Quem participa da conversa de uma visita: administrador, quem marcou, o
-- motorista do carro (qualquer motorista se o carro não tem um), funcionário e
-- responsável da loja da visita e o vendedor do pedido ligado a ela.
create function privado.participa_visita(vid uuid) returns boolean
language sql stable security definer set search_path = public, privado as $$
  select privado.ativo() and exists (
    select 1 from visitas v
    left join carros c on c.id = v.carro_id
    where v.id = vid and (
      privado.eh_admin()
      or v.criado_por = auth.uid()
      or (privado.meu_papel() = 'mot' and (c.motorista_id = auth.uid() or c.motorista_id is null))
      or (privado.meu_papel() in ('func', 'resp') and v.loja_id = privado.minha_loja())
      or (v.pedido_id is not null and exists (select 1 from pedidos p where p.id = v.pedido_id and p.vendedor_id = auth.uid()))
    )
  )
$$;
revoke execute on function privado.participa_visita(uuid) from public;
grant execute on function privado.participa_visita(uuid) to authenticated;

alter table mensagens enable row level security;
alter table conversas_lidas enable row level security;

-- Mensagens não se editam nem se apagam.
create policy mensagens_ler on mensagens for select to authenticated using (privado.participa_visita(visita_id));
create policy mensagens_enviar on mensagens for insert to authenticated
  with check (autor_id = auth.uid() and privado.participa_visita(visita_id));

create policy lidas_minhas on conversas_lidas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and privado.participa_visita(visita_id));

-- O nome do autor vem do perfil, não do aparelho.
create function privado.nome_autor() returns trigger
language plpgsql security definer set search_path = public, privado as $$
begin
  new.autor_nome := coalesce((select nome from profiles where id = new.autor_id), '');
  new.criado_em := least(coalesce(new.criado_em, now()), now());
  return new;
end
$$;
revoke execute on function privado.nome_autor() from public;
create trigger mensagens_autor before insert on mensagens for each row execute function privado.nome_autor();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table mensagens;
  end if;
end
$$;
