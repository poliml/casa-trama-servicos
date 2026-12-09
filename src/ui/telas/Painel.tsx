import { Fragment, useState, type ReactNode } from 'react';
import { useApp } from '../../data/sincronizacao';
import { baixar, planilhaXlsx, relatorioPdf } from '../../domain/exportar';
import { desempenho, fmt1, indicadores, type LinhaDesempenho, type Numeros } from '../../domain/indicadores';
import { anterior, dentro, intervalo, textoPeriodo, type Periodo } from '../../domain/periodo';
import { fmtCurta, fmtData, hojeISO } from '../../domain/regras';
import { completar, BotoesExportar, LinhaItem } from '../itens';
import { Icone, PilulaSinc, Rolagem, useNav, useToast, Vazio } from '../comum';
import { SeletorPeriodo } from '../periodo';

// ---------- comparativo por loja e por vendedor ----------

type Melhor = 'mais' | 'menos';
interface Coluna { nome: string; valor: (n: Numeros) => number | null; texto: (n: Numeros) => string; melhor?: Melhor; unidade?: string }
const COLUNAS: Coluna[] = [
  { nome: 'Pedidos', valor: n => n.pedidos, texto: n => String(n.pedidos), melhor: 'mais' },
  { nome: 'Itens', valor: n => n.itens, texto: n => String(n.itens), melhor: 'mais' },
  { nome: 'Cancelados', valor: n => n.cancelados, texto: n => (n.cancelados ? `${n.cancelados} (${Math.round((100 * n.cancelados) / n.itens)}%)` : String(n.cancelados)), melhor: 'menos' },
  { nome: 'Concluídos', valor: n => n.concluidos, texto: n => String(n.concluidos), melhor: 'mais' },
  { nome: 'Tempo médio', valor: n => n.tempoMedio, texto: n => (n.tempoMedio == null ? '—' : `${fmt1(n.tempoMedio)} d`), melhor: 'menos', unidade: ' d' },
  { nome: 'No prazo', valor: n => n.noPrazo, texto: n => (n.noPrazo == null ? '—' : `${n.noPrazo}%`), melhor: 'mais', unidade: ' p.p.' },
  { nome: 'Atrasos com follow-up', valor: n => (n.atrasos ? Math.round((100 * n.atrasosComFollowup) / n.atrasos) : null), texto: n => (n.atrasos ? `${n.atrasosComFollowup} de ${n.atrasos}` : '—'), melhor: 'mais', unidade: ' p.p.' },
  { nome: 'Atrasados agora', valor: n => n.atrasadosAgora, texto: n => String(n.atrasadosAgora) },
];

/** Seta com a diferença para o período anterior; verde quando melhorou, terracota quando piorou. */
function Variacao({ c, atual, ant }: { c: Coluna; atual: Numeros; ant: Numeros | null }) {
  if (!ant || !c.melhor) return null;
  const a = c.valor(atual), b = c.valor(ant);
  if (a == null || b == null) return null;
  const d = a - b;
  if (Math.abs(d) < 0.05) return <span className="variacao igual" title="Igual ao período anterior">=</span>;
  const bom = c.melhor === 'mais' ? d > 0 : d < 0;
  const txt = `${d > 0 ? '+' : '−'}${c.unidade === ' d' ? fmt1(Math.abs(d)) : Math.round(Math.abs(d))}${c.unidade ?? ''}`;
  return <span className={`variacao ${bom ? 'bom' : 'ruim'}`} title={`Período anterior: ${c.texto(ant)}`}>{d > 0 ? '▲' : '▼'} {txt}</span>;
}

/** Ordem da tabela: coluna (-1 = nome) e direção. Começa pelo número de itens, do maior para o menor. */
interface Ordem { col: number; desc: boolean }

function ordenar(linhas: LinhaDesempenho[], o: Ordem) {
  return [...linhas].sort((a, b) => {
    if (o.col < 0) return (o.desc ? -1 : 1) * a.nome.localeCompare(b.nome, 'pt-BR');
    const va = COLUNAS[o.col].valor(a.atual), vb = COLUNAS[o.col].valor(b.atual);
    if (va == null || vb == null) return va == null && vb == null ? a.nome.localeCompare(b.nome, 'pt-BR') : va == null ? 1 : -1; // sem dado fica no fim
    return (o.desc ? vb - va : va - vb) || a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

function TabelaDesempenho({ titulo, linhas, ativo, aoEscolher, detalhe, busca }: {
  titulo: string; linhas: LinhaDesempenho[]; ativo: string | null; aoEscolher: (chave: string) => void; detalhe?: (l: LinhaDesempenho) => ReactNode; busca?: boolean;
}) {
  const [ordem, setOrdem] = useState<Ordem>({ col: 1, desc: true });
  const [q, setQ] = useState('');
  const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const filtradas = ordenar(q ? linhas.filter(l => sem(`${l.nome} ${l.loja ?? ''}`).includes(sem(q))) : linhas, ordem);
  // toque no cabeçalho: ordena por ela; tocar de novo inverte. Números começam do maior, nomes de A a Z.
  const clicar = (col: number) => setOrdem(o => (o.col === col ? { col, desc: !o.desc } : { col, desc: col >= 0 }));
  const cab = (col: number, nome: string) => {
    const ativa = ordem.col === col;
    return (
      <th key={nome} scope="col" aria-sort={ativa ? (ordem.desc ? 'descending' : 'ascending') : 'none'}>
        <button type="button" className={`ordenar${ativa ? ' ativa' : ''}`} onClick={() => clicar(col)} title={`Ordenar por ${nome.toLowerCase()}`}>
          {nome}<span aria-hidden="true">{ativa ? (ordem.desc ? ' ↓' : ' ↑') : ' ↕'}</span>
        </button>
      </th>
    );
  };
  if (!linhas.length) return <div className="grade"><Vazio>Sem movimento neste período.</Vazio></div>;
  return (
    <>
      {busca && linhas.length > 5 && <input className="entrada" style={{ marginBottom: 10 }} placeholder={`Buscar ${titulo.toLowerCase()}`} value={q} onChange={e => setQ(e.target.value)} aria-label={`Buscar ${titulo.toLowerCase()}`} />}
      <div className="tabela-rolagem" role="region" aria-label={titulo} tabIndex={0}>
        <table className="tabela-desempenho">
          <thead><tr>{cab(-1, titulo)}{COLUNAS.map((c, i) => cab(i, c.nome))}</tr></thead>
          <tbody>
            {filtradas.map(l => (
              <Fragment key={l.chave}>
                <tr className={ativo === l.chave ? 'ativa' : undefined}>
                  <th scope="row">
                    <button type="button" className="link-linha" aria-expanded={ativo === l.chave} onClick={() => aoEscolher(l.chave)}>
                      <span className="quebra">{l.nome}</span>{l.loja && <span className="pequeno mudo"> · {l.loja}</span>}
                    </button>
                    {l.atual.servicos.length > 0 && <div className="pequeno mudo servicos">{l.atual.servicos.slice(0, 3).map(s => `${s.n} ${s.nome}`).join(' · ')}{l.atual.servicos.length > 3 ? ' · …' : ''}</div>}
                  </th>
                  {COLUNAS.map(c => <td key={c.nome}><span>{c.texto(l.atual)}</span><Variacao c={c} atual={l.atual} ant={l.anterior} /></td>)}
                </tr>
                {ativo === l.chave && detalhe && <tr className="detalhe"><td colSpan={COLUNAS.length + 1}>{detalhe(l)}</td></tr>}
              </Fragment>
            ))}
            {!filtradas.length && <tr><td colSpan={COLUNAS.length + 1} className="mudo">Ninguém com esse nome.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Grupos({ titulo, grupos }: { titulo: string; grupos: ReturnType<typeof indicadores>['porVendedor'] }) {
  return (
    <section className="secao">
      <h2>{titulo}</h2>
      <div className="grade">
        {grupos.length ? grupos.map(g => (
          <div key={g.nome} className="cartao">
            <strong className="quebra">{g.nome}</strong>
            <span className="pequeno mudo">{g.concluidos} concluídos · {g.tempoMedio} dias em média · {g.noPrazo} no prazo · {g.atrasadosAgora} atrasado(s) agora</span>
          </div>
        )) : <Vazio>Sem dados ainda.</Vazio>}
      </div>
    </section>
  );
}

export function Painel() {
  const { dados } = useApp();
  const { ir } = useNav();
  const toast = useToast();
  const [periodo, setPeriodo] = useState<Periodo>('30d');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [lojaSel, setLojaSel] = useState<string | null>(null);
  const [vendSel, setVendSel] = useState<string | null>(null);
  const [ini, fim] = intervalo(periodo, de, ate);
  const ant = anterior(ini, fim);
  const txtPeriodo = textoPeriodo(ini, fim);
  const ind = indicadores(dados, dados.pedidos, Date.now(), ini, fim);
  const porLoja = desempenho(dados, dados.pedidos, 'loja', ini, fim, ant);
  const pedidosDaLoja = lojaSel ? dados.pedidos.filter(p => p.loja_id === lojaSel) : dados.pedidos;
  const porVendedor = desempenho(dados, pedidosDaLoja, 'vendedor', ini, fim, ant);
  const nomeLojaSel = lojaSel ? dados.lojas.find(l => l.id === lojaSel)?.curto ?? lojaSel : null;
  const pedidosDoVendedor = (id: string) => pedidosDaLoja
    .filter(p => p.vendedor_id === id && dentro(p.criado_em, ini, fim))
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  const exportar = (tipo: 'xlsx' | 'pdf') => {
    const cab = ['Tipo', 'Nome', 'Loja', ...COLUNAS.map(c => c.nome)];
    const linha = (tipoLinha: string, l: LinhaDesempenho) => [tipoLinha, l.nome, l.loja ?? '', ...COLUNAS.map(c => c.texto(l.atual))];
    const ls = [...porLoja.map(l => linha('Loja', l)), ...porVendedor.map(l => linha('Vendedor', l))];
    if (!ls.length) return toast('Sem movimento neste período');
    const sub = `Período: ${txtPeriodo}${nomeLojaSel ? `  ·  vendedores da loja ${nomeLojaSel}` : ''}`;
    const arquivo = `desempenho-${ini ?? 'inicio'}-a-${fim ?? hojeISO()}`;
    if (tipo === 'xlsx') baixar(planilhaXlsx([cab, ...ls], { aba: 'Desempenho', titulo: 'Desempenho por loja e vendedor · Casa Trama', subtitulo: `${sub}  ·  emitido em ${fmtData(Date.now())}`, larguras: [10, 24, 10, 9, 8, 14, 11, 12, 10, 20, 15] }), `${arquivo}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else baixar(relatorioPdf({
      titulo: 'Desempenho por loja e vendedor', subtitulo: sub,
      resumo: [{ rotulo: 'Pedidos', valor: porLoja.reduce((t, l) => t + l.atual.pedidos, 0) }, { rotulo: 'Itens', valor: porLoja.reduce((t, l) => t + l.atual.itens, 0) },
        { rotulo: 'Tempo médio (dias)', valor: ind.tempoMedio }, { rotulo: 'No prazo', valor: ind.noPrazo }],
      colunas: [{ nome: 'Tipo', largura: 52 }, { nome: 'Nome', largura: 120 }, { nome: 'Loja', largura: 50 },
        ...COLUNAS.map((c, i) => ({ nome: c.nome, largura: [50, 40, 64, 64, 72, 54, 122, 90][i], alinhar: 'direita' as const }))],
      linhas: ls,
    }), `${arquivo}.pdf`, 'application/pdf');
    toast(tipo === 'pdf' ? 'PDF exportado' : 'Planilha exportada');
  };
  const atrasados = completar(dados, dados.pedidos, null).filter(x => x.info.atrasado).sort((a, b) => b.info.diasAtraso - a.info.diasAtraso);
  const semFollowup = atrasados.filter(x => !dados.followups.some(f => f.item_id === x.item.id));
  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">Qualidade do serviço</div><h1>Painel</h1></div>
        <PilulaSinc />
      </div>
      <div className="formulario" style={{ gap: 12, marginBottom: 18 }}>
        <SeletorPeriodo rotulo="Período" periodo={periodo} de={de} ate={ate} aoMudar={(p, d, a) => { setPeriodo(p); setDe(d); setAte(a); }} />
      </div>
      <div className="grade-2">
        <div className="cartao"><span className="pequeno mudo">Tempo médio no período</span><span className="numero">{ind.tempoMedio}<span className="pequeno mudo"> dias</span></span></div>
        <div className="cartao"><span className="pequeno mudo">Concluídos no prazo no período</span><span className="numero">{ind.noPrazo}</span></div>
        <div className="cartao"><span className="pequeno mudo">Em andamento</span><span className="numero">{ind.emAndamento}</span></div>
        <div className="cartao"><span className="pequeno mudo">Atrasados agora</span><span className="numero" style={{ color: 'var(--accent-700)' }}>{atrasados.length}</span></div>
      </div>
      <p className="pequeno mudo">Tempo contado do envio (ou do início do serviço na loja) até o item voltar pronto. O atraso usa o prazo original combinado com a empresa; prorrogações registradas em follow-up não mudam estes números.</p>

      <section className="secao">
        <h2>Desempenho por loja</h2>
        <p className="pequeno mudo">{txtPeriodo[0].toUpperCase() + txtPeriodo.slice(1)}{ant ? ` · setas comparam com ${textoPeriodo(ant[0], ant[1])}` : ''}. Pedidos, itens e cancelados contam pela data do pedido; concluídos, tempo e prazo pela data em que o item ficou pronto. Toque no nome de uma coluna para ordenar e numa loja para ver só os vendedores dela.</p>
        <TabelaDesempenho titulo="Loja" linhas={porLoja} ativo={lojaSel} aoEscolher={k => { setLojaSel(atual => (atual === k ? null : k)); setVendSel(null); }} />
      </section>

      <section className="secao">
        <h2>Desempenho por vendedor{nomeLojaSel ? ` · ${nomeLojaSel}` : ''}</h2>
        <p className="pequeno mudo">
          Toque numa coluna para ordenar e num vendedor para ver os pedidos dele no período.
          {nomeLojaSel && <> <button type="button" className="link-avancada" onClick={() => { setLojaSel(null); setVendSel(null); }}>Ver todas as lojas</button></>}
        </p>
        <TabelaDesempenho titulo="Vendedor" busca linhas={porVendedor} ativo={vendSel} aoEscolher={k => setVendSel(atual => (atual === k ? null : k))}
          detalhe={l => {
            const ps = pedidosDoVendedor(l.chave);
            return ps.length ? <Rolagem itens={ps} nome={['pedido', 'pedidos']} chave={l.chave}>{vis => <div className="pedidos-vendedor">{vis.map(p => (
              <button key={p.id} type="button" className="chip" onClick={() => ir({ tela: 'pedido', pedidoId: p.id })}>Nº {p.numero} · {p.cliente_nome} · {fmtCurta(p.criado_em)}</button>
            ))}</div>}</Rolagem> : <span className="pequeno mudo">Nenhum pedido feito por {l.nome} neste período.</span>;
          }} />
        <div className="linha" style={{ marginTop: 12 }}>
          <button className="btn btn-secundario" onClick={() => exportar('xlsx')}><Icone nome="baixar" tam={16} />Excel do comparativo</button>
          <button className="btn btn-secundario" onClick={() => exportar('pdf')}><Icone nome="baixar" tam={16} />PDF do comparativo</button>
        </div>
      </section>

      <section className="secao">
        <h2>Mês a mês</h2>
        <p className="pequeno mudo">Últimos 6 meses com itens concluídos, sem o filtro de período.</p>
        <div className="grade">
          {ind.meses.length ? ind.meses.map(m => (
            <div key={m.chave} className="cartao">
              <div className="linha entre pequeno"><strong>{m.rotulo}</strong><span className="mudo">{m.concluidos} concluídos · {m.noPrazo} no prazo</span></div>
              <div className="barra" role="img" aria-label={`Tempo médio ${m.tempoMedio} dias`}><div className={m.acimaDoPrazo ? 'alerta' : ''} style={{ width: `${m.largura}%` }} /></div>
              <span className="pequeno mudo">Tempo médio: {m.tempoMedio} dias</span>
            </div>
          )) : <Vazio>Ainda não há itens concluídos.</Vazio>}
        </div>
      </section>

      <Grupos titulo="Por empresa · todo o período" grupos={ind.porEmpresa} />

      <section className="secao">
        <h2>Motivos dos atrasos no período</h2>
        <div className="grade">
          {ind.motivos.length ? ind.motivos.map(m => (
            <div key={m.motivo} className="cartao">
              <div className="linha entre pequeno"><strong>{m.motivo}</strong><span>{m.n}</span></div>
              <div className="barra"><div className="alerta" style={{ width: `${m.largura}%` }} /></div>
            </div>
          )) : <Vazio>Nenhum follow-up registrado ainda.</Vazio>}
        </div>
      </section>

      <section className="secao">
        <h2>Atrasados sem follow-up <span className="contador">{semFollowup.length}</span></h2>
        {semFollowup.length ? <Rolagem itens={semFollowup} auto={false}>{vis => <div className="grade">{vis.map(x => <LinhaItem key={x.item.id} x={x} mostrarLoja mostrarPrestador />)}</div>}</Rolagem> : <div className="grade"><Vazio>Todos os atrasados já têm follow-up.</Vazio></div>}
      </section>

      <section className="secao">
        <h2>Todos os atrasados <span className="contador">{atrasados.length}</span></h2>
        {atrasados.length ? <Rolagem itens={atrasados}>{vis => <div className="grade"><BotoesExportar itens={atrasados} />{vis.map(x => <LinhaItem key={x.item.id} x={x} mostrarLoja mostrarPrestador />)}</div>}</Rolagem> : <div className="grade"><Vazio>Nenhum item atrasado.</Vazio></div>}
      </section>
    </>
  );
}
