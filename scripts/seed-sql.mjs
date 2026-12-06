// Gera SQL com os dados fictícios, incluindo as contas de login, para rodar no
// SQL Editor do Supabase (alternativa ao `npm run seed`). As datas ficam
// relativas ao momento em que o SQL roda, então a demonstração nunca envelhece.
// Uso: node scripts/seed-sql.mjs > seed.sql
import { gerarDados } from './dados-ficticios.mjs';

const senha = process.env.SEED_PASSWORD;
if (!senha || senha.length < 8) {
  console.error('Defina SEED_PASSWORD (pelo menos 8 caracteres) com a senha das contas de demonstração.');
  process.exit(1);
}
const agora = Date.now();
const d = gerarDados(agora);
const q = v => (v === null || v === undefined ? 'null' : typeof v === 'boolean' || typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const horas = iso => Math.round(((agora - new Date(iso).getTime()) / 3_600_000) * 100) / 100;
const dias = dia => Math.round((agora - new Date(dia + 'T12:00:00').getTime()) / 86_400_000);
const num = id => Number(id.slice(-12));
const pessoa = Object.fromEntries(d.pessoas.map((p, i) => [p.usuario, i + 1]));
const empresa = Object.fromEntries(d.empresas.map(e => [e.id, num(e.id)]));
const vals = linhas => linhas.map(l => `(${l.map(q).join(',')})`).join(',\n');

const sql = `-- Dados fictícios da Casa Trama (gerado por scripts/seed-sql.mjs)
create or replace function pg_temp.u(p text, n int) returns uuid language sql immutable as $$ select (lpad(p, 8, '0') || '-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.pessoa(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.h(x numeric) returns timestamptz language sql stable as $$ select now() - x * interval '1 hour' $$;

insert into lojas (id, nome, curto) values
${vals(d.lojas.map(l => [l.id, l.nome, l.curto]))}
on conflict do nothing;
insert into servicos (id, nome, categoria) values
${vals(d.servicos.map(s => [s.id, s.nome, s.categoria]))}
on conflict do nothing;
insert into empresas (id, nome, telefone, interna, lojas)
select pg_temp.u('e', n), nome, tel, interna, string_to_array(lojas, ',') from (values
${vals(d.empresas.map(e => [empresa[e.id], e.nome, e.telefone, e.interna, e.lojas.join(',')]))}
) v(n, nome, tel, interna, lojas) on conflict do nothing;
insert into ofertas (empresa_id, servico_id, dias, dias_uteis, tipos)
select pg_temp.u('e', n), s, dias, uteis, case when tipos = '' then '{}'::text[] else string_to_array(tipos, ',') end from (values
${vals(d.ofertas.map(o => [empresa[o.empresa_id], o.servico_id, o.dias, o.dias_uteis, o.tipos.join(',')]))}
) v(n, s, dias, uteis, tipos) on conflict do nothing;

-- contas de login (senha: ${senha})
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', pg_temp.pessoa(n), 'authenticated', 'authenticated', email,
  extensions.crypt(${q(senha)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
  jsonb_build_object('nome', nome, 'papel', case when papel = 'admin' then 'vend' else papel end, 'loja_id', coalesce(loja, '')),
  now() - n * interval '1 hour', now(), '', '', '', ''
from (values
${vals(d.pessoas.map((p, i) => [i + 1, p.email, p.nome, p.papel, p.loja_id, p.status]))}
) v(n, email, nome, papel, loja, status) on conflict (id) do nothing;
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id, u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u where u.email like '%@casatrama.example.com' on conflict do nothing;
update profiles p set nome = v.nome, papel = v.papel::papel, loja_id = v.loja, status = v.status::status_cadastro
from (values
${vals(d.pessoas.map((p, i) => [i + 1, p.nome, p.papel, p.loja_id, p.status]))}
) v(n, nome, papel, loja, status) where p.id = pg_temp.pessoa(v.n);

insert into pedidos (id, numero, loja_id, vendedor_id, criado_por, cliente_nome, cliente_tel, cliente_end, logistica, criado_em)
select pg_temp.u('a', n), numero, loja, pg_temp.pessoa(vend), pg_temp.pessoa(vend), nome, tel, ende, log::logistica, pg_temp.h(h) from (values
${vals(d.pedidos.map(p => [num(p.id), p.numero, p.loja_id, pessoa[p.vendedor], p.cliente_nome, p.cliente_tel, p.cliente_end, p.logistica, horas(p.criado_em)]))}
) v(n, numero, loja, vend, nome, tel, ende, log, h) on conflict do nothing;

insert into itens (id, pedido_id, servico_id, tipo, lacre, descricao, empresa_id, prestador, interno, prazo_dias, prazo_uteis, etapa, etapa_em, criado_em)
select pg_temp.u('b', n), pg_temp.u('a', ped), serv, tipo, lacre, descr, pg_temp.u('e', emp), prest, interno, dias, uteis, etapa::etapa, pg_temp.h(he), pg_temp.h(hc) from (values
${vals(d.itens.map(i => [num(i.id), num(i.pedido_id), i.servico_id, i.tipo, i.lacre, i.descricao, empresa[i.empresa_id], i.prestador, i.interno, i.prazo_dias, i.prazo_uteis, i.etapa, horas(i.etapa_em), horas(i.criado_em)]))}
) v(n, ped, serv, tipo, lacre, descr, emp, prest, interno, dias, uteis, etapa, he, hc) on conflict do nothing;

insert into item_eventos (id, item_id, etapa, em, por_nome, por_id)
select pg_temp.u('c', n), pg_temp.u('b', item), etapa::etapa, pg_temp.h(h), por, case when quem is null then null else pg_temp.pessoa(quem) end from (values
${vals(d.eventos.map(e => [num(e.id), num(e.item_id), e.etapa, horas(e.em), e.por_nome, e.por_usuario ? pessoa[e.por_usuario] : null]))}
) v(n, item, etapa, h, por, quem) on conflict do nothing;

insert into followups (id, item_id, data, por_nome, por_id, motivo, obs, novo_prazo, criado_em)
select pg_temp.u('f', n), pg_temp.u('b', item), current_date - dd, por, pg_temp.pessoa(quem), motivo, obs, case when np is null then null else current_date - np end, pg_temp.h(h) from (values
${vals(d.followups.map(f => [num(f.id), num(f.item_id), dias(f.data), f.por_nome, pessoa[f.por_usuario], f.motivo, f.obs, f.novo_prazo ? dias(f.novo_prazo) : null, horas(f.criado_em)]))}
) v(n, item, dd, por, quem, motivo, obs, np, h) on conflict do nothing;
`;
process.stdout.write(sql);
