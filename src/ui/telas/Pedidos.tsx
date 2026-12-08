import { useState } from 'react';
import { useApp } from '../../data/sincronizacao';
import { baixar, csv, planilhaXlsx, relatorioPdf } from '../../domain/exportar';
import { DIA, fimDoDia, fmtCurta, fmtData, fmtDia, hojeISO, lugarDoItem, pedidosVisiveis, tituloItem } from '../../domain/regras';
import { ETAPAS, type Perfil } from '../../domain/tipos';
import { Chips, Icone, PilulaSinc, Rolagem, useNav, useToast, Vazio } from '../comum';
import { classeEtapa, completar, type ItemCompleto } from '../itens';

type Filtro = 'andamento' | 'retirada' | 'loja' | 'empresa' | 'prontos' | 'atrasados' | 'entregues' | 'todos';
type Chegada = 'todas' | 'motorista' | 'loja';
const CHEGADA: Record<Chegada, string> = { todas: 'Todas', motorista: 'Coletado na casa', loja: 'Trazido pelo cliente' };
/** Situação de cada item (o filtro vale item a item: um pedido aparece se algum item bater). */
const naSituacao = (x: ItemCompleto, f: Filtro) => {
  const e = x.item.etapa;
  if (f === 'andamento') return lugarDoItem(x) !== null;
  if (f === 'retirada' || f === 'loja' || f === 'empresa' || f === 'prontos') return lugarDoItem(x) === f;
  if (f === 'atrasados') return x.info.atrasado;
  if (f === 'entregues') return e === 'entregue';
  return true;
};
type Periodo = 'tudo' | 'hoje' | '7d' | '30d' | 'mes' | 'outro';
const SITUACAO: Record<Filtro, string> = { andamento: 'Todos em aberto', retirada: 'Aguardando coleta', loja: 'Na loja', empresa: 'Na terceirizada', prontos: 'Pronto para entrega', atrasados: 'Atrasados', entregues: 'Entregues', todos: 'Todas' };
const PERIODOS: { v: Periodo; t: string }[] = [{ v: 'tudo', t: 'Tudo' }, { v: 'hoje', t: 'Hoje' }, { v: '7d', t: '7 dias' }, { v: '30d', t: '30 dias' }, { v: 'mes', t: 'Este mês' }, { v: 'outro', t: 'Escolher datas' }];
const inicioDoDia = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

/** Intervalo [de, até] em AAAA-MM-DD; null quando não há limite. */
function intervalo(periodo: Periodo, de: string, ate: string, agora = Date.now()): [string | null, string | null] {
  const hoje = hojeISO(agora);
  if (periodo === 'hoje') return [hoje, hoje];
  if (periodo === '7d') return [hojeISO(agora - 6 * DIA), hoje];
  if (periodo === '30d') return [hojeISO(agora - 29 * DIA), hoje];
  if (periodo === 'mes') return [hoje.slice(0, 8) + '01', hoje];
  if (periodo === 'outro') return [de || null, ate || null];
  return [null, null];
}

export function Pedidos({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const { nav, ir } = useNav();
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('andamento');
  const [loja, setLoja] = useState(nav.loja ?? 'todas');
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [chegada, setChegada] = useState<Chegada>('todas');
  const [avancada, setAvancada] = useState(false);
  const [bLacre, setBLacre] = useState('');
  const [bCliente, setBCliente] = useState('');
  const [bEmpresa, setBEmpresa] = useState('');
  const toast = useToast();
  const [ini, fim] = intervalo(periodo, de, ate);
  const noPeriodo = (criado: string) => { const t = new Date(criado).getTime(); return (!ini || t >= inicioDoDia(ini)) && (!fim || t <= fimDoDia(fim)); };
  const admin = eu.papel === 'admin';
  const visiveis = pedidosVisiveis(dados, eu);
  const itens = completar(dados, visiveis, eu);
  const busca = q.trim().toLowerCase();
  const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); // ignora acentos
  const fLacre = bLacre.replace(/\D/g, ''), fCliente = sem(bCliente);
  const camposAtivos = avancada && !!(fLacre || fCliente || bEmpresa);
  const empresas = [...new Set(itens.map(x => x.item.prestador).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const bate = (x: ItemCompleto) =>
    naSituacao(x, filtro)
    && (chegada === 'todas' || x.pedido.logistica === chegada)
    && (!busca || sem(`${x.pedido.numero} ${x.pedido.cliente_nome} ${x.item.lacre} ${x.item.descricao} ${x.item.prestador}`).includes(sem(busca)))
    && (!avancada || ((!fLacre || (x.item.lacre ?? '').includes(fLacre))
      && (!fCliente || sem(x.pedido.cliente_nome).includes(fCliente))
      && (!bEmpresa || x.item.prestador === bEmpresa)));
  const cartoes = visiveis
    .filter(p => !admin || loja === 'todas' || p.loja_id === loja)
    .filter(p => noPeriodo(p.criado_em))
    .map(p => {
      const xs = itens.filter(x => x.pedido.id === p.id && bate(x)); // só os itens que batem com os filtros
      return { p, xs, atrasado: xs.some(x => x.info.atrasado) };
    })
    .filter(c => c.xs.length > 0)
    .sort((a, b) => b.p.criado_em.localeCompare(a.p.criado_em));
  const limparBusca = () => { setBLacre(''); setBCliente(''); setBEmpresa(''); };
  const nome = (id: string) => dados.perfis.find(u => u.id === id)?.nome ?? '';
  const nomeLoja = (id: string) => dados.lojas.find(l => l.id === id)?.curto ?? '';

  // ---------- exportação do que está na tela ----------
  const itensTela: ItemCompleto[] = cartoes.flatMap(c => c.xs);
  const textoPeriodo = ini && fim ? (ini === fim ? fmtDia(ini) : `${fmtDia(ini)} a ${fmtDia(fim)}`) : ini ? `a partir de ${fmtDia(ini)}` : fim ? `até ${fmtDia(fim)}` : 'todo o período';
  const descricaoFiltros = [
    `Pedidos feitos em ${textoPeriodo}`,
    `Situação: ${SITUACAO[filtro]}`,
    chegada !== 'todas' ? CHEGADA[chegada] : '',
    admin ? `Loja: ${loja === 'todas' ? 'todas' : nomeLoja(loja)}` : nomeLoja(eu.loja_id ?? ''),
    busca ? `Busca: "${q.trim()}"` : '',
    avancada && fLacre ? `Lacre: ${fLacre}` : '',
    avancada && fCliente ? `Cliente: ${bCliente.trim()}` : '',
    avancada && bEmpresa ? `Empresa: ${bEmpresa}` : '',
  ].filter(Boolean).join('  ·  ');
  const colunas = ['Pedido', 'Data', 'Loja', 'Cliente', 'Vendedor', 'Item', 'Serviço', 'Lacre', 'Empresa', 'Situação', 'Prazo', 'Dias de atraso', 'Como chegou'];
  const linhas = () => itensTela.map(x => [
    x.pedido.numero, fmtData(x.pedido.criado_em), nomeLoja(x.pedido.loja_id), x.pedido.cliente_nome, nome(x.pedido.vendedor_id),
    x.item.descricao, tituloItem(dados, x.item), x.item.lacre || '—', x.item.prestador || '—', ETAPAS[x.item.etapa],
    x.info.prazo ? fmtData(x.info.prazo) : '—', x.info.atrasado ? x.info.diasAtraso : 0, CHEGADA[x.pedido.logistica],
  ] as (string | number)[]);
  const conta = (f: (x: ItemCompleto) => boolean) => itensTela.filter(f).length;
  const arquivo = `pedidos-${ini ?? 'inicio'}-a-${fim ?? hojeISO()}`;
  const exportar = (tipo: 'pdf' | 'xlsx' | 'csv') => {
    if (!itensTela.length) return toast('Nada para exportar com esses filtros');
    const ls = linhas();
    if (tipo === 'csv') baixar(csv([colunas, ...ls]), `${arquivo}.csv`, 'text/csv;charset=utf-8');
    else if (tipo === 'xlsx') baixar(planilhaXlsx([colunas, ...ls], { aba: 'Pedidos', titulo: 'Relatório de pedidos · Casa Trama', subtitulo: `${descricaoFiltros}  ·  ${cartoes.length} pedido(s), ${ls.length} item(ns)  ·  emitido em ${fmtData(Date.now())}`, larguras: [9, 12, 10, 22, 14, 42, 34, 8, 22, 20, 12, 14, 20] }), `${arquivo}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else baixar(relatorioPdf({
      titulo: 'Relatório de pedidos',
      subtitulo: descricaoFiltros,
      resumo: [
        { rotulo: 'Pedidos', valor: cartoes.length },
        { rotulo: 'Itens', valor: ls.length },
        { rotulo: 'Aguardando coleta', valor: conta(x => naSituacao(x, 'retirada')) },
        { rotulo: 'Na loja', valor: conta(x => naSituacao(x, 'loja')) },
        { rotulo: 'Na terceirizada', valor: conta(x => naSituacao(x, 'empresa')) },
        { rotulo: 'Pronto para entrega', valor: conta(x => naSituacao(x, 'prontos')) },
        { rotulo: 'Atrasados', valor: conta(x => x.info.atrasado), destaque: true },
        { rotulo: 'Entregues', valor: conta(x => x.item.etapa === 'entregue') },
      ],
      colunas: [
        { nome: 'Pedido', largura: 40 }, { nome: 'Data', largura: 58 }, { nome: 'Loja', largura: 46 }, { nome: 'Cliente', largura: 82 }, { nome: 'Vendedor', largura: 56 },
        { nome: 'Item', largura: 110 }, { nome: 'Serviço', largura: 100 }, { nome: 'Lacre', largura: 34 }, { nome: 'Empresa', largura: 82 }, { nome: 'Situação', largura: 66 },
        { nome: 'Prazo', largura: 58 }, { nome: 'Atraso', largura: 38, alinhar: 'direita' },
      ],
      linhas: ls.map(l => [...l.slice(0, 11), Number(l[11]) > 0 ? `${l[11]} d` : '—']),
      realce: l => l[11] !== '—',
    }), `${arquivo}.pdf`, 'application/pdf');
    toast(tipo === 'pdf' ? 'PDF exportado' : tipo === 'xlsx' ? 'Planilha exportada' : 'CSV exportado');
  };

  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">{admin ? 'Todas as lojas' : dados.lojas.find(l => l.id === eu.loja_id)?.nome}</div><h1>Pedidos</h1></div>
        <div className="linha"><PilulaSinc />{eu.papel !== 'mot' && <button className="btn btn-primario" onClick={() => ir({ tela: 'novo' })}><Icone nome="mais" tam={18} />Novo pedido</button>}</div>
      </div>
      <div className="formulario" style={{ gap: 12 }}>
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 14, top: 14, color: 'var(--muted)' }}><Icone nome="busca" tam={18} /></span>
          <input className="entrada" style={{ paddingLeft: 42 }} placeholder="Buscar pedido, cliente, lacre ou empresa" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar" />
        </div>
        <button type="button" className={`link-avancada${avancada ? ' aberta' : ''}`} aria-expanded={avancada} onClick={() => setAvancada(v => !v)}>
          {avancada ? 'Fechar busca avançada' : 'Busca avançada: lacre, cliente e empresa'}{camposAtivos && !avancada ? ' (ativa)' : ''}
        </button>
        {avancada && <div className="cartao busca-avancada">
          <div className="campos">
            <label><span className="pequeno mudo">Nº do lacre</span><input className="entrada" inputMode="numeric" placeholder="Ex.: 3319" value={bLacre} onChange={e => setBLacre(e.target.value)} aria-label="Número do lacre" /></label>
            <label><span className="pequeno mudo">Cliente</span><input className="entrada" placeholder="Nome do cliente" value={bCliente} onChange={e => setBCliente(e.target.value)} aria-label="Nome do cliente" /></label>
            <label className="largo"><span className="pequeno mudo">Empresa terceirizada</span>
              <select className="entrada" value={bEmpresa} onChange={e => setBEmpresa(e.target.value)} aria-label="Empresa terceirizada">
                <option value="">Todas as empresas</option>
                {empresas.map(e => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
          </div>
          {camposAtivos && <button type="button" className="link-avancada" onClick={limparBusca}>Limpar campos</button>}
        </div>}
        {admin && <div className="periodo"><span className="pequeno mudo">Loja</span><Chips rotulo="Loja" opcoes={[{ v: 'todas', t: 'Todas' }, ...dados.lojas.map(l => ({ v: l.id, t: l.curto }))]} valor={loja} aoMudar={setLoja} /></div>}
        <div className="periodo">
          <span className="pequeno mudo">Situação</span>
          <Chips<Filtro> rotulo="Situação" opcoes={[{ v: 'andamento', t: 'Todos em aberto' }, { v: 'retirada', t: 'Aguardando coleta' }, { v: 'loja', t: 'Na loja' }, { v: 'empresa', t: 'Na terceirizada' }, { v: 'prontos', t: 'Pronto para entrega' }, { v: 'atrasados', t: 'Atrasados' }, { v: 'entregues', t: 'Entregues' }, { v: 'todos', t: 'Todos' }]} valor={filtro} aoMudar={setFiltro} />
        </div>
        <div className="periodo">
          <span className="pequeno mudo">Como chegou</span>
          <Chips<Chegada> rotulo="Como chegou" opcoes={[{ v: 'todas', t: 'Todos' }, { v: 'motorista', t: 'Coletado na casa' }, { v: 'loja', t: 'Trazido pelo cliente' }]} valor={chegada} aoMudar={setChegada} />
        </div>
        <div className="periodo">
          <span className="pequeno mudo">Data do pedido</span>
          <Chips<Periodo> rotulo="Período" opcoes={PERIODOS} valor={periodo} aoMudar={setPeriodo} />
          {periodo === 'outro' && <div className="datas">
            <label><span className="pequeno mudo">De</span><input type="date" className="entrada" value={de} max={ate || undefined} onChange={e => setDe(e.target.value)} aria-label="Data inicial" /></label>
            <label><span className="pequeno mudo">Até</span><input type="date" className="entrada" value={ate} min={de || undefined} onChange={e => setAte(e.target.value)} aria-label="Data final" /></label>
          </div>}
        </div>
      </div>
      <div className="cartao exportar" style={{ marginTop: 18 }}>
        <div className="linha entre">
          <div><strong>{cartoes.length} {cartoes.length === 1 ? 'pedido' : 'pedidos'} · {itensTela.length} {itensTela.length === 1 ? 'item' : 'itens'}</strong><div className="pequeno mudo">{textoPeriodo[0].toUpperCase() + textoPeriodo.slice(1)} · {SITUACAO[filtro].toLowerCase()}</div></div>
        </div>
        <div className="linha">
          <button className="btn btn-primario" onClick={() => exportar('pdf')} disabled={!itensTela.length}><Icone nome="baixar" tam={16} />PDF</button>
          <button className="btn btn-secundario" onClick={() => exportar('xlsx')} disabled={!itensTela.length}><Icone nome="baixar" tam={16} />Excel</button>
          <button className="btn btn-secundario" onClick={() => exportar('csv')} disabled={!itensTela.length}><Icone nome="baixar" tam={16} />CSV</button>
        </div>
      </div>
      {cartoes.length ? <Rolagem itens={cartoes} nome={['pedido', 'pedidos']} chave={[q, filtro, loja, periodo, de, ate, chegada, avancada, bLacre, bCliente, bEmpresa].join('|')}>{vis => <div className="grade" style={{ marginTop: 18 }}>
        {vis.map(({ p, xs, atrasado }) => (
          <button key={p.id} className="cartao" onClick={() => ir({ tela: 'pedido', pedidoId: p.id })}>
            <div className="linha entre"><span className="lacre"><small>Nº </small>{p.numero}</span>{atrasado && <span className="tag forte">Atrasado</span>}</div>
            <strong>{p.cliente_nome}</strong>
            <span className="pequeno mudo">{[admin ? dados.lojas.find(l => l.id === p.loja_id)?.curto : '', nome(p.vendedor_id), p.logistica === 'motorista' ? 'Motorista' : 'Cliente na loja', fmtCurta(p.criado_em)].filter(Boolean).join(' · ')}</span>
            {xs.map(x => (
              <div key={x.item.id} className="linha entre pequeno">
                <span className="quebra">{tituloItem(dados, x.item)}{x.item.lacre ? ` · #${x.item.lacre}` : ''}</span>
                <span className={classeEtapa(x.item.etapa)}>{ETAPAS[x.item.etapa]}</span>
              </div>
            ))}
          </button>
        ))}
      </div>}</Rolagem> : <div className="grade" style={{ marginTop: 18 }}><Vazio>Nenhum pedido com esse filtro ou busca.</Vazio></div>}
    </>
  );
}
