-- Fotos antes e depois da lavagem, e problemas encontrados na volta.
-- As fotos que já existem foram tiradas no cadastro ou na retirada: são "antes".
alter table item_fotos add column momento text not null default 'antes'
  check (momento in ('antes', 'depois'));

-- Problema encontrado quando o item volta da empresa. Vira um PDF com as
-- fotos de antes e depois para enviar à empresa.
create table ocorrencias (
  id        uuid primary key,
  item_id   uuid not null references itens (id) on delete cascade,
  problemas text[] not null check (cardinality(problemas) > 0),
  obs       text not null default '',
  por_nome  text not null,
  por_id    uuid references profiles (id) default auth.uid(),
  criado_em timestamptz not null default now()
);
create index on ocorrencias (item_id);
alter table ocorrencias enable row level security;

-- Quem vê o item lê; quem trabalha na loja do pedido (ou o admin) registra.
create policy ocorrencias_ler on ocorrencias for select to authenticated using (privado.ve_item(item_id));
create policy ocorrencias_criar on ocorrencias for insert to authenticated with check (
  por_id = auth.uid()
  and privado.ve_item(item_id)
  and (privado.eh_admin() or exists (
    select 1 from itens i join pedidos p on p.id = i.pedido_id
    where i.id = item_id and p.loja_id = privado.minha_loja() and privado.meu_papel() <> 'mot'
  ))
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table ocorrencias;
  end if;
end
$$;
