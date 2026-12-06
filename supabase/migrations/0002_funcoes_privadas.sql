-- Tira as funções auxiliares das regras de acesso da API pública (/rest/v1/rpc)
-- e fecha as funções de gatilho. Só decidir_cadastro e definir_papel continuam
-- chamáveis pelo app, e elas mesmas conferem quem pode usá-las.
create schema if not exists privado;
grant usage on schema privado to authenticated;

revoke execute on function atualiza_etapa(), novo_usuario(), protege_perfil() from authenticated;

alter function meu_papel() set schema privado;
alter function minha_loja() set schema privado;
alter function ativo() set schema privado;
alter function eh_admin() set schema privado;
alter function ve_pedido(pedidos) set schema privado;
alter function ve_item(uuid) set schema privado;
alter function pode_registrar_etapa(uuid, etapa) set schema privado;

alter function privado.meu_papel() set search_path = public, privado;
alter function privado.minha_loja() set search_path = public, privado;
alter function privado.ativo() set search_path = public, privado;
alter function privado.eh_admin() set search_path = public, privado;
alter function privado.ve_pedido(pedidos) set search_path = public, privado;
alter function privado.ve_item(uuid) set search_path = public, privado;
alter function privado.pode_registrar_etapa(uuid, etapa) set search_path = public, privado;
alter function protege_perfil() set search_path = public, privado;
alter function decidir_cadastro(uuid, boolean) set search_path = public, privado;
alter function definir_papel(uuid, papel, text) set search_path = public, privado;
