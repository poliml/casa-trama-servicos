-- Problema na entrega ao cliente: o motorista (quando é ele quem entrega) ou o
-- funcionário registra com fotos; "cliente não aceitou" deixa o item pronto na loja.

-- Fotos tiradas na entrega ao cliente.
alter table item_fotos drop constraint if exists item_fotos_momento_check;
alter table item_fotos add constraint item_fotos_momento_check check (momento in ('antes', 'depois', 'entrega'));

-- Onde o problema apareceu: na volta da empresa (como até aqui) ou na entrega.
alter table ocorrencias add column momento text not null default 'volta' check (momento in ('volta', 'entrega'));
alter table ocorrencias add column recusado boolean not null default false;
alter table ocorrencias add constraint ocorrencias_recusa_na_entrega check (not recusado or momento = 'entrega');

-- Quem registra: quem trabalha na loja do pedido (ou o admin), como antes;
-- na entrega, também o motorista dos pedidos que ele entrega.
drop policy ocorrencias_criar on ocorrencias;
create policy ocorrencias_criar on ocorrencias for insert to authenticated with check (
  por_id = auth.uid()
  and privado.ve_item(item_id)
  and (privado.eh_admin() or exists (
    select 1 from itens i join pedidos p on p.id = i.pedido_id
    where i.id = item_id and (
      (p.loja_id = privado.minha_loja() and privado.meu_papel() <> 'mot')
      or (momento = 'entrega' and privado.meu_papel() = 'mot' and p.logistica = 'motorista')
    )
  ))
);
