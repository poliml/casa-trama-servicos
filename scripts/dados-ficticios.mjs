// Gera os dados fictícios da Casa Trama para demonstração.
// Nenhum nome, endereço ou telefone aqui é real: os telefones usam o DDD 00,
// que não existe, e os endereços não citam cidade.

const DIA = 86_400_000;

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** uuid determinístico, para o seed poder rodar de novo sem duplicar */
const PREFIXO = { e: 'e', p: 'a', i: 'b', v: 'c', f: 'f' };
const uuid = (n, tipo) => `${PREFIXO[tipo].padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

const somaPrazo = (inicio, dias, uteis) => {
  if (!uteis) return inicio + dias * DIA;
  const d = new Date(inicio);
  let n = dias;
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) n--; }
  return d.getTime();
};
const iso = t => new Date(t).toISOString();
const dia = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const LOJAS = [
  { id: 'centro', nome: 'Casa Trama Centro', curto: 'Centro' },
  { id: 'jardins', nome: 'Casa Trama Jardins', curto: 'Jardins' },
  { id: 'litoral', nome: 'Casa Trama Litoral', curto: 'Litoral' },
];

export const SERVICOS = [
  { id: 'tl', nome: 'Lavagem de tapete', categoria: 'tapete' },
  { id: 'ti', nome: 'Impermeabilização de tapete', categoria: 'tapete' },
  { id: 'el', nome: 'Lavagem de estofado', categoria: 'estofado' },
  { id: 'ei', nome: 'Impermeabilização de estofado', categoria: 'estofado' },
  { id: 'rp', nome: 'Reparo de móveis', categoria: 'movel' },
];

const naoPersa = ['Sintético', 'Lã', 'Couro', 'Outro'];
export const EMPRESAS = [
  { id: uuid(1, 'e'), nome: 'Na própria loja', telefone: '', interna: true, lojas: ['centro', 'jardins', 'litoral'],
    ofertas: [{ s: 'el', d: 2, u: true }, { s: 'ei', d: 2, u: true }, { s: 'rp', d: 5, u: true }] },
  { id: uuid(2, 'e'), nome: 'Lavanderia Aurora', telefone: '(00) 3000-1010', interna: false, lojas: ['centro', 'jardins'],
    ofertas: [{ s: 'tl', d: 10, t: naoPersa }, { s: 'ti', d: 10, t: naoPersa }] },
  { id: uuid(3, 'e'), nome: 'Ateliê Oriente', telefone: '(00) 3000-2020', interna: false, lojas: ['centro', 'jardins'],
    ofertas: [{ s: 'tl', d: 15, t: ['Persa'] }, { s: 'ti', d: 15, t: ['Persa'] }] },
  { id: uuid(4, 'e'), nome: 'Marcenaria Vale Verde', telefone: '(00) 99000-3030', interna: false, lojas: ['centro', 'jardins'],
    ofertas: [{ s: 'rp', d: 30 }] },
  { id: uuid(5, 'e'), nome: 'Lavanderia Maré', telefone: '(00) 3000-4040', interna: false, lojas: ['litoral'],
    ofertas: [{ s: 'tl', d: 12 }, { s: 'ti', d: 12 }] },
  { id: uuid(6, 'e'), nome: 'Oficina Litoral Móveis', telefone: '(00) 99000-5050', interna: false, lojas: ['litoral'],
    ofertas: [{ s: 'rp', d: 25 }] },
];

// [nome, usuário, papel, loja, status]
export const PESSOAS = [
  ['Administração', 'admin', 'admin', null, 'ativo'],
  ['Clara', 'clara', 'resp', 'centro', 'ativo'], ['Lúcia', 'lucia', 'resp', 'jardins', 'ativo'], ['Otávio', 'otavio', 'resp', 'litoral', 'ativo'],
  ['Ana', 'ana', 'vend', 'centro', 'ativo'], ['Bruno', 'bruno', 'vend', 'centro', 'ativo'], ['Carla', 'carla', 'vend', 'jardins', 'ativo'],
  ['Renata', 'renata', 'vend', 'jardins', 'ativo'], ['Diego', 'diego', 'vend', 'litoral', 'ativo'], ['Eduardo', 'eduardo', 'vend', 'litoral', 'ativo'],
  ['João', 'joao', 'func', 'centro', 'ativo'], ['Paula', 'paula', 'func', 'jardins', 'ativo'], ['Marcos', 'marcos', 'func', 'litoral', 'ativo'],
  ['Rafael', 'rafael', 'mot', 'centro', 'ativo'], ['Sérgio', 'sergio', 'mot', 'litoral', 'ativo'],
  ['Tiago', 'tiago', 'vend', 'centro', 'pendente'], ['Júlia', 'julia', 'func', 'jardins', 'pendente'], ['Caio', 'caio', 'mot', 'litoral', 'pendente'],
].map(([nome, usuario, papel, loja_id, status]) => ({ nome, usuario, email: `${usuario}@casatrama.example.com`, papel, loja_id, status }));

const CLIENTES = ['Patrícia Gomes', 'Lucas Ferreira', 'Juliana Prado', 'Ricardo Nunes', 'Camila Ribeiro', 'André Souza', 'Beatriz Moura', 'Gustavo Lopes',
  'Tatiane Araújo', 'Marcelo Teixeira', 'Simone Barros', 'Felipe Cardoso', 'Vanessa Pinto', 'Rodrigo Melo', 'Aline Castro', 'Paulo Reis', 'Lívia Martins',
  'Sandra Alves', 'Maria Oliveira', 'Carlos Mendes', 'Helena Costa', 'Roberto Lima', 'Fernanda Rocha', 'Igor Santana', 'Bianca Freitas', 'Murilo Dias',
  'Natália Campos', 'Otávio Peixoto', 'Renan Moraes', 'Yasmin Torres'];
/** Regiões de Curitiba usadas na agenda de exemplo (tempo de carro até a base, em minutos). */
export const REGIOES_CWB = [['Centro', 10], ['Boa Vista', 25], ['Boqueirão', 30], ['Cajuru', 30], ['Santa Felicidade', 25]];
/** Ruas reais de Curitiba com o bairro e a região (índice em REGIOES_CWB); os números são inventados. */
export const ENDERECOS_CWB = [
  ['Rua XV de Novembro', 'Centro', 0], ['Av. Sete de Setembro', 'Batel', 0], ['Av. República Argentina', 'Água Verde', 0], ['Rua Comendador Araújo', 'Batel', 0],
  ['Av. Paraná', 'Boa Vista', 1], ['Av. Erasto Gaertner', 'Bacacheri', 1],
  ['Av. Marechal Floriano Peixoto', 'Boqueirão', 2], ['Rua Francisco Derosso', 'Xaxim', 2],
  ['Av. Comendador Franco', 'Uberaba', 3], ['Rua Professor Nivaldo Braga', 'Capão da Imbuia', 3],
  ['Av. Manoel Ribas', 'Santa Felicidade', 4], ['Via Vêneto', 'Santa Felicidade', 4],
];
export const endCwb = (rua, bairro, numero) => `${rua}, ${numero} – ${bairro}, Curitiba`;
const DESC = {
  tl: ['Tapete sala 2,50 × 3,50 cinza mescla', 'Tapete quarto 1,50 × 2,00 off-white', 'Passadeira 0,60 × 2,00 vinho', 'Tapete redondo 1,80 m bege, pelo de pet', 'Tapete 2,00 × 2,50 azul, mancha de café'],
  ti: ['Tapete sala 2,00 × 3,00 areia', 'Tapete varanda 1,60 × 2,30 verde', 'Tapete infantil 1,40 × 2,00 colorido'],
  el: ['Sofá 2 lugares suede caramelo', 'Poltrona de veludo verde, mancha no braço', 'Cadeiras de jantar (6) tecido linho', 'Puff redondo couro sintético'],
  ei: ['Sofá retrátil 3 lugares linho cru', 'Chaise de linho cinza', 'Banco estofado de entrada'],
  rp: ['Mesa de centro, tampo riscado', 'Aparador com porta empenada', 'Cadeira de balanço, encosto solto', 'Cômoda, puxadores quebrados'],
};
const MOTIVOS = ['Fila na empresa', 'Falta de insumo', 'Dano ou retrabalho', 'Transporte', 'Aguardando aprovação do cliente', 'Outro'];
const VEND = { centro: ['ana', 'bruno'], jardins: ['carla', 'renata'], litoral: ['diego', 'eduardo'] };
const FUNC = { centro: 'João', jardins: 'Paula', litoral: 'Marcos' };
const MOT = { centro: 'Rafael', jardins: 'Rafael', litoral: 'Sérgio' };

const etapasDo = (interno, logistica) => [
  ...(logistica === 'motorista' ? ['retirada'] : []),
  ...(interno ? ['servico', 'pronto', 'entregue'] : ['enviado', 'servico', 'pronto', 'recebido', 'entregue']),
];

/**
 * Gera pedidos, itens, histórico e follow-ups. Os vendedores aparecem pelo
 * usuário ('ana'); o script de envio troca pelo id real de cada conta.
 */
export function gerarDados(agora = Date.now()) {
  const R = rng(20261206), pega = a => a[Math.floor(R() * a.length)];
  const nomeDe = u => PESSOAS.find(p => p.usuario === u).nome;
  const ofertas = EMPRESAS.flatMap(e => e.ofertas.map(o => ({ empresa_id: e.id, servico_id: o.s, dias: o.d, dias_uteis: !!o.u, tipos: o.t ?? [] })));
  const pedidos = [], itens = [], eventos = [], followups = [];
  let num = 4700, lacre = 3010, nItem = 0, nEv = 0, nFu = 0;

  for (let k = 0; k < 48; k++) {
    const loja = k % 7 === 6 ? 'litoral' : R() < 0.6 ? 'centro' : 'jardins';
    const sorteio = 0.3 + R() * 115;
    const travado = k % 6 === 3;                               // alguns pedidos parados na empresa, já atrasados
    const idade = travado ? 14 + (k % 5) * 6 : k < 6 ? 0.2 + R() * 4 : sorteio;   // e alguns de hoje e dos últimos dias
    const logistica = R() < 0.3 ? 'motorista' : 'loja';
    const vendedor = pega(VEND[loja]);
    const criado = agora - idade * DIA;
    const p = {
      id: uuid(k + 1, 'p'), numero: String((num += 3 + Math.floor(R() * 15))), loja_id: loja, vendedor, criado_em: iso(criado), logistica,
      cliente_nome: CLIENTES[k % CLIENTES.length], cliente_tel: `(00) 9${String(1000 + Math.floor(R() * 8999))}-${String(1000 + Math.floor(R() * 8999))}`,
      cliente_end: ((e, numero) => (R(), endCwb(e[0], e[1], numero)))(pega(ENDERECOS_CWB), 10 + Math.floor(R() * 1900)), // R() extra: mesma sequência de sorteios de antes
    };
    const n = 1 + (R() < 0.35 ? 1 : 0) + (R() < 0.1 ? 1 : 0);
    for (let j = 0; j < n; j++) {
      const serv = pega(['tl', 'tl', 'tl', 'ti', 'el', 'ei', 'rp']);
      const tapete = serv === 'tl' || serv === 'ti';
      const tipo = tapete ? (R() < 0.22 ? 'Persa' : pega(['Sintético', 'Sintético', 'Sintético', 'Lã', 'Couro'])) : '';
      const opcoes = EMPRESAS.filter(e => e.lojas.includes(loja)).flatMap(e => e.ofertas.filter(o => o.s === serv && (!tapete || !o.t || o.t.includes(tipo))).map(o => ({ e, o })));
      if (!opcoes.length) continue;
      const { e, o } = pega(opcoes);
      const interno = e.interna;
      const ets = etapasDo(interno, logistica);
      const fim = ets.indexOf(interno ? 'pronto' : 'recebido');
      // quanto do prazo já passou define em que etapa o item está
      const prazoDias = o.u ? o.d * 1.4 : o.d;
      const frac = idade / prazoDias;
      const atrasa = R() < 0.3;                       // alguns serviços estouram o prazo
      let idx;
      if (logistica === 'motorista' && idade < 1) idx = 0;
      else if (frac >= 1.25) idx = atrasa && R() < 0.8 && frac < 3 ? ets.indexOf('servico') : ets.length - 1;
      else if (frac >= 0.9) idx = atrasa ? Math.max(ets[0] === 'retirada' ? 1 : 0, fim - 1) : R() < 0.5 ? fim : ets.length - 1;
      else idx = Math.max(ets[0] === 'retirada' ? 1 : 0, Math.min(fim - 1, Math.floor(frac * fim)));
      if (logistica === 'motorista' && idade < 1) idx = 0;
      if (travado && !interno) idx = ets.indexOf('servico');

      const it = {
        id: uuid(++nItem, 'i'), pedido_id: p.id, servico_id: serv, tipo, lacre: tapete ? String((lacre += 7 + Math.floor(R() * 60))) : '',
        descricao: pega(DESC[serv]), empresa_id: e.id, prestador: e.nome, interno, prazo_dias: o.d, prazo_uteis: !!o.u,
        etapa: ets[idx], etapa_em: iso(criado), criado_em: iso(criado),
      };
      // horários das etapas: o início conta do primeiro passo depois da retirada
      const t0 = logistica === 'motorista' ? criado + 0.3 * DIA : criado;
      const prazo = somaPrazo(t0, o.d, !!o.u);
      const duracao = (prazo - t0) * (atrasa ? 1.15 + R() * 0.5 : 0.55 + R() * 0.4);
      const tempos = ets.map((et, i) => {
        if (et === 'retirada') return criado;
        if (i < fim) return t0 + (duracao * (i - (ets[0] === 'retirada' ? 1 : 0))) / Math.max(1, fim - (ets[0] === 'retirada' ? 1 : 0)) * 0.9;
        if (i === fim) return t0 + duracao;
        return t0 + duracao + (1 + R() * 3) * DIA;
      });
      for (let i = 0; i <= idx; i++) {
        const t = Math.min(tempos[i], agora - (idx - i) * 60_000);
        const et = ets[i];
        const por = et === 'retirada' ? nomeDe(vendedor) : et === 'entregue' ? (logistica === 'motorista' ? MOT[loja] : nomeDe(vendedor)) : i === 1 && ets[0] === 'retirada' ? MOT[loja] : FUNC[loja];
        eventos.push({ id: uuid(++nEv, 'v'), item_id: it.id, etapa: et, em: iso(t), por_nome: por, por_usuario: et === 'retirada' || (et === 'entregue' && logistica === 'loja') ? vendedor : null });
      }
      it.etapa_em = eventos.at(-1).em;
      // follow-up do vendedor quando o prazo estourou
      const concluiu = idx >= fim ? tempos[fim] : null;
      const estourou = (concluiu ?? agora) > prazo;
      if (estourou && R() < 0.7 && prazo + DIA < agora) {
        const contato = prazo + DIA;
        const novo = R() < 0.6 ? dia(contato + (3 + Math.floor(R() * 6)) * DIA) : null;
        followups.push({ id: uuid(++nFu, 'f'), item_id: it.id, data: dia(contato), por_nome: nomeDe(vendedor), por_usuario: vendedor, motivo: pega(MOTIVOS),
          obs: pega(['A empresa pediu mais alguns dias.', 'Falei por telefone com o atendimento.', '', 'Vão priorizar este item.']), novo_prazo: novo, criado_em: iso(contato) });
      }
      itens.push(it);
    }
    if (itens.some(i => i.pedido_id === p.id)) pedidos.push(p);
  }
  return { lojas: LOJAS, servicos: SERVICOS, empresas: EMPRESAS.map(({ ofertas: _o, ...e }) => e), ofertas, pessoas: PESSOAS, pedidos, itens, eventos, followups };
}
