-- O vendedor só cadastra o pedido (e segue com o follow-up e as demais etapas).
-- As fotos e a confirmação da coleta e da entrega passam a ser do funcionário
-- da loja (e do responsável; do motorista quando ele vai à casa do cliente).
-- Todo item novo começa em "retirada" (aguardando coleta), também quando o
-- cliente traz o tapete na loja.

create or replace function privado.pode_registrar_etapa(item uuid, alvo etapa) returns boolean
language plpgsql stable security definer set search_path = public, privado as $$
declare
  p pedidos;
  r papel := meu_papel();
  mesma_loja boolean;
  coletado boolean;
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
  if alvo = 'retirada' then
    -- abertura do item, no cadastro do pedido
    return r <> 'mot' and mesma_loja;
  end if;
  if alvo = 'entregue' then
    return (r in ('resp', 'func') and mesma_loja)
        or (p.logistica = 'motorista' and r = 'mot');
  end if;
  if r = 'mot' then
    -- o motorista confirma a retirada, o que leva o item para a etapa seguinte
    return p.logistica = 'motorista' and alvo in ('enviado', 'servico');
  end if;
  if r = 'vend' then
    -- a coleta (primeira etapa depois do cadastro) é do funcionário; depois dela o vendedor segue
    coletado := exists (select 1 from item_eventos e where e.item_id = item and e.etapa not in ('retirada', 'cancelado'));
    return mesma_loja and coletado;
  end if;
  return mesma_loja;
end
$$;

-- O vendedor cadastra o item sempre aguardando a coleta.
drop policy itens_criar on itens;
create policy itens_criar on itens for insert to authenticated with check (
  privado.meu_papel() <> 'mot'
  and (privado.meu_papel() <> 'vend' or etapa = 'retirada')
  and exists (select 1 from pedidos p where p.id = pedido_id and privado.ve_pedido(p))
);

-- Fotos: de quem vê o item, menos o vendedor.
drop policy fotos_criar on item_fotos;
create policy fotos_criar on item_fotos for insert to authenticated with check (
  privado.ve_item(item_id) and privado.meu_papel() <> 'vend'
);
