// Testa a migração do banco num Postgres local (PGlite), simulando o que o
// Supabase oferece: o esquema auth, os papéis anon/authenticated e auth.uid().
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG_PADRAO, tempoTurno } from '../src/domain/agenda';

const REG_CENTRO = '50000000-0000-0000-0000-000000000001';
const REG_LONGE = '50000000-0000-0000-0000-000000000002';

const db = new PGlite();
const sql = ['0001_casa_trama.sql', '0002_funcoes_privadas.sql', '0003_fotos_antes_depois.sql', '0004_funcionario_coleta_entrega.sql', '0005_agenda_carros.sql', '0006_chat_visitas.sql', '0007_problema_na_entrega.sql'].map(f => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')).join('\n');

const U = {
  admin: '00000000-0000-0000-0000-000000000001',
  respCentro: '00000000-0000-0000-0000-000000000002',
  ana: '00000000-0000-0000-0000-000000000003',
  bruno: '00000000-0000-0000-0000-000000000004',
  func: '00000000-0000-0000-0000-000000000005',
  mot: '00000000-0000-0000-0000-000000000006',
  novo: '00000000-0000-0000-0000-000000000007',
  respJardins: '00000000-0000-0000-0000-000000000008',
};
const PED_ANA = '10000000-0000-0000-0000-000000000001';
const PED_MOT = '10000000-0000-0000-0000-000000000002';
const ITEM_ANA = '20000000-0000-0000-0000-000000000001';
const ITEM_MOT = '20000000-0000-0000-0000-000000000002';
let n = 0;
const uuid = () => `30000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;

async function como<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
}
const falha = async (p: Promise<unknown>) => { let erro = ''; try { await p; } catch (e) { erro = String(e); } expect(erro).not.toBe(''); return erro; };

beforeAll(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  await db.exec(sql);
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    grant select on lojas to anon;
    insert into lojas values ('centro','Casa Trama Centro','Centro'), ('jardins','Casa Trama Jardins','Jardins');
    insert into servicos values ('tl','Lavagem de tapete','tapete');
    insert into empresas (id, nome, lojas) values ('40000000-0000-0000-0000-000000000001','Lavanderia Aurora','{centro,jardins}');
    insert into ofertas values ('40000000-0000-0000-0000-000000000001','tl',10,false,'{}');
  `);
  const users: [string, string, string, string | null][] = [
    [U.admin, 'Admin', 'admin', null], [U.respCentro, 'Rita', 'resp', 'centro'], [U.ana, 'Ana', 'vend', 'centro'], [U.bruno, 'Bruno', 'vend', 'centro'],
    [U.func, 'João', 'func', 'centro'], [U.mot, 'Rafael', 'mot', 'centro'], [U.respJardins, 'Lia', 'resp', 'jardins'],
  ];
  for (const [id, nome, papel, loja] of users) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, `${nome.toLowerCase()}@x.example.com`, JSON.stringify({ nome, papel: papel === 'admin' ? 'vend' : papel, loja_id: loja })]);
    await db.query(`update profiles set papel = $2, status = 'ativo' where id = $1`, [id, papel]);
  }
  // cadastro feito pelo app pedindo papel de administrador
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'novo@x.example.com', $2)`, [U.novo, JSON.stringify({ nome: 'Novo', papel: 'admin', loja_id: 'centro' })]);
});

describe('cadastro e aprovação', () => {
  it('cria perfil pendente e não deixa se cadastrar como administrador', async () => {
    const r = await db.query<{ papel: string; status: string }>(`select papel, status from profiles where id = $1`, [U.novo]);
    expect(r.rows[0]).toEqual({ papel: 'vend', status: 'pendente' });
  });
  it('pendente não lê pedidos nem muda o próprio papel', async () => {
    const r = await como(U.novo, () => db.query(`select * from pedidos`));
    expect(r.rows.length).toBe(0);
    await falha(como(U.novo, () => db.query(`update profiles set papel = 'admin' where id = $1`, [U.novo])));
  });
  it('responsável de outra loja não aprova; o da loja aprova', async () => {
    await falha(como(U.respJardins, () => db.query(`select decidir_cadastro($1, true)`, [U.novo])));
    await como(U.respCentro, () => db.query(`select decidir_cadastro($1, true)`, [U.novo]));
    const r = await db.query<{ status: string }>(`select status from profiles where id = $1`, [U.novo]);
    expect(r.rows[0].status).toBe('ativo');
  });
  it('anônimo lê as lojas para a tela de cadastro', async () => {
    const r = await como(null, () => db.query(`select id from lojas`));
    expect(r.rows.length).toBe(2);
  });
});

describe('pedidos por papel', () => {
  it('vendedor cria pedido próprio, mas não em nome de outro', async () => {
    await como(U.ana, async () => {
      await db.query(`insert into pedidos (id, numero, loja_id, vendedor_id, cliente_nome, cliente_tel, logistica) values ($1,'4821','centro',$2,'Cliente','(00) 90000-0001','loja')`, [PED_ANA, U.ana]);
      await db.query(`insert into itens (id, pedido_id, servico_id, descricao, prestador, prazo_dias, etapa) values ($1,$2,'tl','Tapete 2x3','Lavanderia Aurora',10,'retirada')`, [ITEM_ANA, PED_ANA]);
      await db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'retirada','Ana',$3)`, [uuid(), ITEM_ANA, U.ana]);
    });
    // o vendedor não cadastra item já coletado
    await falha(como(U.ana, () => db.query(`insert into itens (id, pedido_id, servico_id, descricao, prestador, prazo_dias, etapa) values ($1,$2,'tl','Tapete 1x1','Lavanderia Aurora',10,'enviado')`, [uuid(), PED_ANA])));
    await falha(como(U.ana, () => db.query(`insert into pedidos (id, numero, loja_id, vendedor_id, cliente_nome, cliente_tel) values ($1,'4822','centro',$2,'X','(00) 90000-0002')`, [uuid(), U.bruno])));
  });
  it('funcionário cria pedido com motorista; motorista só vê esses', async () => {
    await como(U.func, async () => {
      await db.query(`insert into pedidos (id, numero, loja_id, vendedor_id, cliente_nome, cliente_tel, cliente_end, logistica) values ($1,'4830','centro',$2,'Cliente 2','(00) 90000-0003','Rua das Acácias, 10','motorista')`, [PED_MOT, U.bruno]);
      await db.query(`insert into itens (id, pedido_id, servico_id, descricao, prestador, prazo_dias, etapa) values ($1,$2,'tl','Tapete 1x1','Lavanderia Aurora',10,'retirada')`, [ITEM_MOT, PED_MOT]);
      await db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'retirada','João',$3)`, [uuid(), ITEM_MOT, U.func]);
    });
    const r = await como(U.mot, () => db.query<{ id: string }>(`select id from pedidos`));
    expect(r.rows.map(x => x.id)).toEqual([PED_MOT]);
  });
  it('vendedor só vê os próprios pedidos; funcionário vê a loja', async () => {
    expect((await como(U.bruno, () => db.query<{ id: string }>(`select id from pedidos`))).rows.map(x => x.id)).toEqual([PED_MOT]);
    expect((await como(U.func, () => db.query(`select id from pedidos`))).rows.length).toBe(2);
    expect((await como(U.respJardins, () => db.query(`select id from pedidos`))).rows.length).toBe(0);
  });
});

describe('agenda com limite de tempo dos carros', () => {
  const amanha = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10);
  const reservar = (u: string, v: Record<string, unknown>, encaixe: string | null = null) =>
    como(u, async () => (await db.query<{ carro: string }>(`select reservar_visita($1::jsonb, $2) carro`, [JSON.stringify(v), encaixe])).rows[0].carro);
  const visita = (extra: Record<string, unknown> = {}) => ({ id: uuid(), tipo: 'home_test', cliente_nome: 'Cliente', endereco: 'Rua A, 1', data: amanha, turno: 'manha', regiao_id: REG_CENTRO, ...extra });
  it('base e carros: todos leem, só o administrador muda', async () => {
    await db.exec(`update logistica_config set base_end = 'Base'; insert into regioes (id, nome, min_base) values ('${REG_CENTRO}', 'Centro', 10), ('${REG_LONGE}', 'Zona Sul', 40);`);
    await falha(como(U.ana, () => db.query(`insert into regioes (nome, min_base) values ('X', 5)`)));
    expect((await como(U.ana, () => db.query(`select * from carros`))).rows.length).toBe(2);
    await como(U.ana, () => db.query(`update carros set min_manha = 999`));
    expect((await db.query<{ m: number }>(`select max(min_manha) m from carros`)).rows[0].m).toBe(240);
    await como(U.admin, () => db.query(`update carros set min_manha = 150`));
    expect((await db.query<{ m: number }>(`select max(min_manha) m from carros`)).rows[0].m).toBe(150);
  });
  it('vendedor não insere visita direto, só pela reserva', async () => {
    const c = (await db.query<{ id: string }>(`select id from carros limit 1`)).rows[0].id;
    await falha(como(U.ana, () => db.query(`insert into visitas (id, tipo, loja_id, cliente_nome, endereco, data, turno, carro_id, duracao_min) values ($1,'coleta','centro','X','Y',$2,'manha',$3,20)`, [uuid(), amanha, c])));
  });
  it('enche os carros e recusa quando o turno lota; reenviar não duplica', async () => {
    // home test no Centro: 60 min + 10 de estrada em cada trecho. 150 min por carro → 2 por carro (10+60+10+60+10)
    const v1 = visita();
    const c1 = await reservar(U.ana, v1);
    expect(await reservar(U.ana, v1)).toBe(c1);
    const c2 = await reservar(U.ana, visita());
    expect(c2).not.toBe(c1); // vai para o carro mais livre
    await reservar(U.bruno, visita());
    await reservar(U.ana, visita());
    expect((await db.query<{ n: number }>(`select count(*)::int n from visitas where data = $1 and turno = 'manha'`, [amanha])).rows[0].n).toBe(4);
    const erro = await falha(reservar(U.ana, visita()));
    expect(erro).toContain('Turno lotado');
    // a tarde continua livre
    await reservar(U.ana, visita({ turno: 'tarde' }));
  });
  it('vendedor não encaixa; responsável encaixa com motivo', async () => {
    await falha(reservar(U.ana, visita(), 'urgente'));
    const id = uuid();
    await reservar(U.respCentro, { ...visita(), id }, 'Cliente viaja amanhã');
    expect((await db.query<{ e: string }>(`select encaixe_motivo e from visitas where id = $1`, [id])).rows[0].e).toBe('Cliente viaja amanhã');
  });
  it('motorista não marca; data passada e outra loja são recusadas', async () => {
    await falha(reservar(U.mot, visita({ turno: 'tarde' })));
    await falha(reservar(U.ana, visita({ turno: 'tarde', data: '2020-01-01' })));
    await falha(reservar(U.ana, visita({ turno: 'tarde', pedido_id: PED_MOT })));
  });
  it('cancelar devolve a vaga; motorista marca feita; vendedor não marca feita', async () => {
    const [{ id }] = (await db.query<{ id: string }>(`select id from visitas where data = $1 and turno = 'manha' and criado_por = $2 and carro_id not in (select carro_id from visitas where encaixe_motivo is not null) order by id limit 1`, [amanha, U.ana])).rows;
    await falha(como(U.ana, () => db.query(`select mudar_visita($1, 'feita')`, [id])));
    await falha(como(U.respJardins, () => db.query(`select mudar_visita($1, 'cancelada')`, [id])));
    await como(U.ana, () => db.query(`select mudar_visita($1, 'cancelada', 'cliente desistiu')`, [id]));
    const r = await db.query<{ situacao: string; obs: string }>(`select situacao, obs from visitas where id = $1`, [id]);
    expect(r.rows[0]).toEqual({ situacao: 'cancelada', obs: 'Ana: cliente desistiu' });
    await reservar(U.ana, visita()); // a vaga voltou
    const [{ id: outra }] = (await db.query<{ id: string }>(`select id from visitas where situacao = 'marcada' limit 1`)).rows;
    await como(U.mot, () => db.query(`select mudar_visita($1, 'feita')`, [outra]));
  });
  it('o app calcula o tempo do turno igual ao banco', async () => {
    await db.query(`insert into visitas (id, tipo, loja_id, cliente_nome, endereco, regiao_id, data, turno, carro_id, duracao_min) select $1,'coleta','centro','X','Sem região',null,$2,'manha',id,20 from carros order by nome limit 1`, [uuid(), amanha]);
    await db.query(`insert into visitas (id, tipo, loja_id, cliente_nome, endereco, regiao_id, data, turno, carro_id, duracao_min) select $1,'coleta','centro','X','Longe',$3,$2,'manha',id,20 from carros order by nome desc limit 1`, [uuid(), amanha, REG_LONGE]);
    const regioes = [{ id: REG_CENTRO, nome: 'Centro', min_base: 10, ativo: true }, { id: REG_LONGE, nome: 'Zona Sul', min_base: 40, ativo: true }];
    const tempos = new Map(regioes.map(r => [r.id, r.min_base]));
    const carros = (await db.query<{ id: string }>(`select id from carros order by nome`)).rows;
    for (const c of carros) {
      for (const nova of [REG_LONGE, null]) {
        const banco = Number((await db.query<{ t: string }>(`select privado.tempo_turno($1, $2, 'manha', $3, 20) t`, [c.id, amanha, nova])).rows[0].t);
        const vs = (await db.query<{ id: string; regiao_id: string | null; duracao_min: number }>(`select id, regiao_id, duracao_min from visitas where carro_id = $1 and data = $2 and turno = 'manha' and situacao <> 'cancelada' order by id`, [c.id, amanha])).rows;
        const app = tempoTurno([...vs, { regiao_id: nova, duracao_min: 20 }], tempos, CONFIG_PADRAO);
        expect(app).toBe(banco);
      }
    }
  });
});

describe('conversa por visita', () => {
  const dia = new Date(Date.now() + 86_400_000 * 3).toISOString().slice(0, 10);
  let vid = '';
  let carro = '';
  const enviar = (u: string, texto: string, extra = '') =>
    como(u, () => db.query(`insert into mensagens (id, visita_id, texto${extra ? ', autor_id' : ''}) values ($1, $2, $3${extra ? ', $4' : ''})`, extra ? [uuid(), vid, texto, extra] : [uuid(), vid, texto]));
  const ler = async (u: string) => (await como(u, () => db.query<{ texto: string; autor_nome: string }>(`select texto, autor_nome from mensagens where visita_id = $1 order by criado_em, id`, [vid]))).rows;
  it('quem marcou, o motorista do carro e a loja conversam; o nome vem do perfil', async () => {
    vid = uuid();
    carro = (await como(U.ana, async () => (await db.query<{ c: string }>(`select reservar_visita($1::jsonb, null) c`, [JSON.stringify({ id: vid, tipo: 'coleta', cliente_nome: 'Cli', endereco: 'Rua B, 2', data: dia, turno: 'tarde', regiao_id: REG_CENTRO })])).rows[0].c));
    await db.query(`update carros set motorista_id = $1 where id = $2`, [U.mot, carro]);
    await enviar(U.ana, 'Cliente pediu para ligar antes');
    await enviar(U.mot, 'Cheguei');
    await enviar(U.func, 'Ok');
    await enviar(U.respCentro, 'Combinado');
    expect((await ler(U.ana)).map(m => m.autor_nome)).toEqual(['Ana', 'Rafael', 'João', 'Rita']);
    expect((await ler(U.mot)).length).toBe(4);
    expect((await ler(U.admin)).length).toBe(4);
  });
  it('quem não participa não lê nem escreve; ninguém fala em nome de outro', async () => {
    expect((await ler(U.bruno)).length).toBe(0);
    expect((await ler(U.respJardins)).length).toBe(0);
    await falha(enviar(U.bruno, 'oi'));
    await falha(enviar(U.respJardins, 'oi'));
    await falha(enviar(U.ana, 'sou o Rafael', U.mot));
    await falha(enviar(U.ana, '   '));
    // outro motorista no carro: o Rafael sai da conversa
    await db.query(`update carros set motorista_id = $1 where id = $2`, [U.admin, carro]);
    expect((await ler(U.mot)).length).toBe(0);
    await db.query(`update carros set motorista_id = null where id = $1`, [carro]);
    expect((await ler(U.mot)).length).toBe(4);
  });
  it('mensagem não muda nem some; cada um marca só a própria leitura', async () => {
    await como(U.ana, () => db.query(`update mensagens set texto = 'x'`));
    await como(U.ana, () => db.query(`delete from mensagens`));
    expect((await ler(U.admin)).map(m => m.texto)).not.toContain('x');
    expect((await ler(U.admin)).length).toBe(4);
    await como(U.mot, () => db.query(`insert into conversas_lidas (visita_id) values ($1) on conflict (user_id, visita_id) do update set lido_em = now()`, [vid]));
    await falha(como(U.ana, () => db.query(`insert into conversas_lidas (user_id, visita_id) values ($1, $2)`, [U.mot, vid])));
    await falha(como(U.bruno, () => db.query(`insert into conversas_lidas (visita_id) values ($1)`, [vid])));
    expect((await como(U.ana, () => db.query(`select * from conversas_lidas`))).rows.length).toBe(0);
  });
});

describe('etapas e follow-up', () => {
  const pode = (u: string, item: string, alvo: string) => como(u, async () => (await db.query<{ ok: boolean }>(`select privado.pode_registrar_etapa($1, $2::etapa) ok`, [item, alvo])).rows[0].ok);
  it('a coleta e as fotos são do funcionário, não do vendedor', async () => {
    await falha(como(U.ana, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'enviado','Ana',$3)`, [uuid(), ITEM_ANA, U.ana])));
    await falha(como(U.ana, () => db.query(`insert into item_fotos (id, item_id, caminho) values ($1,$2,'v.jpg')`, [uuid(), ITEM_ANA])));
    await como(U.func, () => db.query(`insert into item_fotos (id, item_id, caminho) values ($1,$2,'c.jpg')`, [uuid(), ITEM_ANA]));
    await como(U.func, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'enviado','João',$3)`, [uuid(), ITEM_ANA, U.func]));
  });
  it('depois da coleta o vendedor segue com as etapas, mas a entrega é do funcionário', async () => {
    expect(await pode(U.ana, ITEM_ANA, 'pronto')).toBe(true);
    expect(await pode(U.ana, ITEM_ANA, 'entregue')).toBe(false);
    expect(await pode(U.func, ITEM_ANA, 'entregue')).toBe(true);
    expect(await pode(U.respCentro, ITEM_ANA, 'entregue')).toBe(true);
    expect(await pode(U.respJardins, ITEM_ANA, 'entregue')).toBe(false);
    await como(U.func, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'servico','João',$3)`, [uuid(), ITEM_ANA, U.func]));
  });
  it('motorista confirma retirada; vendedor não registra em nome de outro', async () => {
    await como(U.mot, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'enviado','Rafael',$3)`, [uuid(), ITEM_MOT, U.mot]));
    await falha(como(U.ana, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'pronto','Ana',$3)`, [uuid(), ITEM_ANA, U.func])));
  });
  it('etapa atual segue o horário do evento, e o cancelamento vale sempre', async () => {
    // evento registrado sem internet, com horário anterior: não volta a etapa
    await como(U.func, () => db.query(`insert into item_eventos (id, item_id, etapa, em, por_nome, por_id) values ($1,$2,'enviado', now() - interval '3 days','João',$3)`, [uuid(), ITEM_ANA, U.func]));
    expect((await db.query<{ etapa: string }>(`select etapa from itens where id = $1`, [ITEM_ANA])).rows[0].etapa).toBe('servico');
    expect((await db.query(`select * from item_eventos where item_id = $1`, [ITEM_ANA])).rows.length).toBe(4);
    await como(U.ana, () => db.query(`insert into item_eventos (id, item_id, etapa, em, por_nome, por_id) values ($1,$2,'cancelado', now() - interval '1 day','Ana',$3)`, [uuid(), ITEM_ANA, U.ana]));
    await como(U.func, () => db.query(`insert into item_eventos (id, item_id, etapa, por_nome, por_id) values ($1,$2,'pronto','João',$3)`, [uuid(), ITEM_ANA, U.func]));
    expect((await db.query<{ etapa: string }>(`select etapa from itens where id = $1`, [ITEM_ANA])).rows[0].etapa).toBe('cancelado');
  });
  it('só o vendedor do pedido registra follow-up, e o novo prazo não pode ser antes do contato', async () => {
    await como(U.ana, () => db.query(`insert into followups (id, item_id, data, por_nome, por_id, motivo, novo_prazo) values ($1,$2,current_date,'Ana',$3,'Fila na empresa',current_date + 3)`, [uuid(), ITEM_ANA, U.ana]));
    await falha(como(U.func, () => db.query(`insert into followups (id, item_id, data, por_nome, por_id, motivo) values ($1,$2,current_date,'João',$3,'Outro')`, [uuid(), ITEM_ANA, U.func])));
    await falha(como(U.ana, () => db.query(`insert into followups (id, item_id, data, por_nome, por_id, motivo, novo_prazo) values ($1,$2,current_date,'Ana',$3,'Outro',current_date - 1)`, [uuid(), ITEM_ANA, U.ana])));
  });
  it('só o administrador mexe em empresas', async () => {
    await falha(como(U.respCentro, () => db.query(`insert into empresas (nome) values ('X')`)));
    await como(U.admin, () => db.query(`insert into empresas (nome) values ('Oficina Nova')`));
  });
});

describe('fotos antes e depois e ocorrências', () => {
  it('foto nova é "antes" por padrão e só aceita antes ou depois', async () => {
    const id = uuid();
    await como(U.func, () => db.query(`insert into item_fotos (id, item_id, caminho) values ($1,$2,'x.jpg')`, [id, ITEM_ANA]));
    const r = await db.query<{ momento: string }>(`select momento from item_fotos where id = $1`, [id]);
    expect(r.rows[0].momento).toBe('antes');
    await como(U.func, () => db.query(`insert into item_fotos (id, item_id, caminho, momento) values ($1,$2,'y.jpg','depois')`, [uuid(), ITEM_ANA]));
    await falha(como(U.func, () => db.query(`insert into item_fotos (id, item_id, caminho, momento) values ($1,$2,'z.jpg','durante')`, [uuid(), ITEM_ANA])));
  });
  it('funcionário da loja registra problema; motorista, outra loja e problema vazio não', async () => {
    const ins = (u: string, probs: string) => como(u, () => db.query(`insert into ocorrencias (id, item_id, problemas, obs, por_nome, por_id) values ($1,$2,$3,'Mancha na borda','X',$4)`, [uuid(), ITEM_MOT, probs, u]));
    await ins(U.func, '{Mancha}');
    await falha(ins(U.mot, '{Mancha}'));
    await falha(ins(U.respJardins, '{Mancha}'));
    await falha(ins(U.func, '{}'));
    await falha(como(U.func, () => db.query(`insert into ocorrencias (id, item_id, problemas, por_nome, por_id) values ($1,$2,'{Rasgo}','X',$3)`, [uuid(), ITEM_MOT, U.respCentro])));
    const lidas = await como(U.mot, () => db.query(`select id from ocorrencias where item_id = $1`, [ITEM_MOT]));
    expect(lidas.rows.length).toBe(1);
    const outra = await como(U.respJardins, () => db.query(`select id from ocorrencias`));
    expect(outra.rows.length).toBe(0);
  });
  it('na entrega: motorista do pedido registra, com foto "entrega"; recusa só vale na entrega', async () => {
    const ins = (u: string, momento: string, recusado = false) => como(u, () => db.query(`insert into ocorrencias (id, item_id, momento, recusado, problemas, por_nome, por_id) values ($1,$2,$3,$4,'{Avaria no transporte}','X',$5)`, [uuid(), ITEM_MOT, momento, recusado, u]));
    await ins(U.mot, 'entrega');
    await ins(U.mot, 'entrega', true);
    await ins(U.func, 'entrega');
    await falha(ins(U.mot, 'volta'));
    await falha(ins(U.func, 'volta', true));
    await falha(ins(U.respJardins, 'entrega'));
    await falha(ins(U.func, 'durante'));
    await falha(como(U.mot, () => db.query(`insert into ocorrencias (id, item_id, momento, problemas, por_nome, por_id) values ($1,$2,'entrega','{Outro}','X',$3)`, [uuid(), ITEM_ANA, U.mot])));
    await como(U.mot, () => db.query(`insert into item_fotos (id, item_id, caminho, momento) values ($1,$2,'e.jpg','entrega')`, [uuid(), ITEM_MOT]));
    const r = await db.query<{ momento: string }>(`select momento from ocorrencias where problemas = '{Mancha}'`);
    expect(r.rows.every(x => x.momento === 'volta')).toBe(true);
  });
});

describe('dados fictícios do seed', () => {
  it('entram no banco sem erro e respeitam as regras', async () => {
    const { gerarDados } = await import('../scripts/dados-ficticios.mjs');
    const d = gerarDados();
    const banco = new PGlite();
    await banco.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
    await banco.exec(sql);
    const ins = async (tabela: string, linhas: Record<string, unknown>[]) => {
      for (const l of linhas) {
        const cols = Object.keys(l);
        await banco.query(`insert into ${tabela} (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, cols.map(c => Array.isArray(l[c]) ? l[c] : l[c]));
      }
    };
    await ins('lojas', d.lojas); await ins('servicos', d.servicos); await ins('empresas', d.empresas); await ins('ofertas', d.ofertas);
    const ids: Record<string, string> = {};
    for (const [i, p] of d.pessoas.entries()) {
      const id = `00000000-0000-4000-9000-${String(i + 1).padStart(12, '0')}`;
      ids[p.usuario] = id;
      await banco.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [id, p.email, JSON.stringify({ nome: p.nome, papel: p.papel, loja_id: p.loja_id ?? '' })]);
      await banco.query(`update profiles set papel = $2, loja_id = $3, status = $4 where id = $1`, [id, p.papel, p.loja_id, p.status]);
    }
    await ins('pedidos', d.pedidos.map(({ vendedor, ...p }: { vendedor: string }) => ({ ...p, vendedor_id: ids[vendedor] })));
    await ins('itens', d.itens);
    await ins('item_eventos', d.eventos.map(({ por_usuario, ...e }: { por_usuario: string | null }) => ({ ...e, por_id: por_usuario ? ids[por_usuario] : null })));
    await ins('followups', d.followups.map(({ por_usuario, ...f }: { por_usuario: string }) => ({ ...f, por_id: ids[por_usuario] })));
    const r = await banco.query<{ n: number }>(`select count(*)::int n from itens i where etapa <> (select etapa from item_eventos e where e.item_id = i.id order by em desc limit 1)`);
    expect(r.rows[0].n).toBe(0);
    expect(d.pedidos.length).toBeGreaterThan(30);
    expect(d.followups.length).toBeGreaterThan(3);
    const texto = JSON.stringify(d);
    // endereços de exemplo são ruas de Curitiba (pedido do Lucas); nomes de empresas e telefones continuam inventados
    for (const real of ['Naturale', 'Premyer', 'S.A Tapetes', 'Bom Lar', 'Joinville', '(41)', '(47)']) expect(texto).not.toContain(real);
  });
});
