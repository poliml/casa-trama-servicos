// Coloca os dados fictícios da Casa Trama no seu projeto Supabase.
//
// Uso (no seu computador, nunca no Netlify):
//   1. cp .env.seed.example .env.seed  e preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
//   2. npm run seed
//
// Pode rodar de novo: os registros têm ids fixos e não duplicam.
import { createClient } from '@supabase/supabase-js';
import { gerarDados } from './dados-ficticios.mjs';

const url = process.env.SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
const senha = process.env.SEED_PASSWORD;
if (!senha || senha.length < 8) {
  console.error('Defina SEED_PASSWORD (pelo menos 8 caracteres) com a senha das contas de demonstração.');
  process.exit(1);
}
if (!url || !chave) {
  console.error('Preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env.seed');
  process.exit(1);
}
const sb = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
const ok = (r, oque) => { if (r.error) { console.error(`Erro em ${oque}: ${r.error.message}`); process.exit(1); } return r.data; };

const d = gerarDados();
console.log('Lojas, serviços e empresas…');
ok(await sb.from('lojas').upsert(d.lojas), 'lojas');
ok(await sb.from('servicos').upsert(d.servicos), 'serviços');
ok(await sb.from('empresas').upsert(d.empresas), 'empresas');
ok(await sb.from('ofertas').upsert(d.ofertas), 'ofertas');

console.log('Contas de demonstração…');
const existentes = new Map();
for (let pagina = 1; ; pagina++) {
  const { data, error } = await sb.auth.admin.listUsers({ page: pagina, perPage: 200 });
  if (error) { console.error(error.message); process.exit(1); }
  data.users.forEach(u => existentes.set(u.email, u.id));
  if (data.users.length < 200) break;
}
const ids = {};
for (const p of d.pessoas) {
  let id = existentes.get(p.email);
  if (!id) {
    const r = ok(await sb.auth.admin.createUser({ email: p.email, password: senha, email_confirm: true, user_metadata: { nome: p.nome, papel: p.papel === 'admin' ? 'vend' : p.papel, loja_id: p.loja_id ?? '' } }), `conta ${p.email}`);
    id = r.user.id;
  }
  ids[p.usuario] = id;
  ok(await sb.from('profiles').update({ nome: p.nome, papel: p.papel, loja_id: p.loja_id, status: p.status }).eq('id', id), `perfil ${p.email}`);
}

console.log('Pedidos, itens e histórico…');
const pedidos = d.pedidos.map(({ vendedor, ...p }) => ({ ...p, vendedor_id: ids[vendedor], criado_por: ids[vendedor] }));
ok(await sb.from('pedidos').upsert(pedidos), 'pedidos');
ok(await sb.from('itens').upsert(d.itens), 'itens');
const eventos = d.eventos.map(({ por_usuario, ...e }) => ({ ...e, por_id: por_usuario ? ids[por_usuario] : null }));
for (let i = 0; i < eventos.length; i += 500) ok(await sb.from('item_eventos').upsert(eventos.slice(i, i + 500), { onConflict: 'id', ignoreDuplicates: true }), 'histórico');
const fus = d.followups.map(({ por_usuario, ...f }) => ({ ...f, por_id: ids[por_usuario] }));
ok(await sb.from('followups').upsert(fus, { onConflict: 'id', ignoreDuplicates: true }), 'follow-ups');

console.log(`Pronto: ${pedidos.length} pedidos, ${d.itens.length} itens, ${fus.length} follow-ups.`);
console.log(`Entre com qualquer conta, por exemplo admin@casatrama.example.com, senha "${senha}".`);
