import { useState } from 'react';
import { app, useApp } from '../../data/sincronizacao';
import { fmtCurta, pedidosVisiveis, relativo } from '../../domain/regras';
import { PAPEIS, type Perfil } from '../../domain/tipos';
import { PilulaSinc, Stat, useNav, useToast, Vazio } from '../comum';
import { BotoesExportar, completar, LinhaItem, useAcoes, type ItemCompleto } from '../itens';

const porPrazo = (xs: ItemCompleto[]) => [...xs].sort((a, b) => (a.info.prazo ?? 0) - (b.info.prazo ?? 0));
const mesmoDia = (a: number | string, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

function Secao({ titulo, itens, vazio, ...op }: { titulo: string; itens: ItemCompleto[]; vazio: string; acao?: boolean; mostrarLoja?: boolean; mostrarEndereco?: boolean; mostrarPrestador?: boolean; aoAgir?: (x: ItemCompleto) => void }) {
  return (
    <section className="secao">
      <h2>{titulo} <span className="contador">{itens.length}</span></h2>
      <div className="grade">
        {itens.length ? itens.map(x => <LinhaItem key={x.item.id} x={x} {...op} />) : <Vazio>{vazio}</Vazio>}
      </div>
    </section>
  );
}

function SecaoAtrasados({ itens, ...op }: { itens: ItemCompleto[]; acao?: boolean; aoAgir?: (x: ItemCompleto) => void }) {
  return (
    <section className="secao">
      <h2>Atrasados <span className="contador">{itens.length}</span></h2>
      <div className="grade">{itens.length ? <><BotoesExportar itens={itens} />{itens.map(x => <LinhaItem key={x.item.id} x={x} {...op} mostrarPrestador />)}</> : <Vazio>Nenhum item atrasado.</Vazio>}</div>
    </section>
  );
}

function Aprovacoes({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const toast = useToast();
  const loja = (id: string | null) => dados.lojas.find(l => l.id === id)?.curto ?? '';
  const pend = dados.perfis.filter(u => u.status === 'pendente' && (eu.papel === 'admin' || (u.loja_id === eu.loja_id && u.papel !== 'resp')));
  if (!pend.length) return null;
  return (
    <section className="secao">
      <h2>Cadastros para aprovar <span className="contador">{pend.length}</span></h2>
      <div className="grade">
        {pend.map(u => (
          <div className="cartao" key={u.id}>
            <strong>{u.nome}</strong>
            <span className="pequeno mudo">{PAPEIS[u.papel]}{u.loja_id ? ` · ${loja(u.loja_id)}` : ''} · {u.email} · pediu há {relativo(u.criado_em)}</span>
            <div className="linha">
              <button className="btn btn-verde" onClick={() => { void app.executar({ tipo: 'cadastro', perfilId: u.id, aprovar: true }); toast(`${u.nome} aprovado(a)`); }}>Aprovar</button>
              <button className="btn btn-secundario" onClick={() => { void app.executar({ tipo: 'cadastro', perfilId: u.id, aprovar: false }); toast(`Cadastro de ${u.nome} recusado`); }}>Recusar</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

type Filtro = 'andamento' | 'prontos' | 'atrasados' | 'fora' | 'naLoja' | 'retiradas' | 'entregas';

export function Inicio({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  // Clicar num contador mostra só aquela lista; clicar de novo volta a mostrar tudo.
  const ver = (f: Filtro) => !filtro || filtro === f;
  const botao = (f: Filtro) => ({ ativo: filtro === f, aoClicar: () => setFiltro(atual => (atual === f ? null : f)) });
  const { ir } = useNav();
  const { avancar, janela } = useAcoes();
  const agora = Date.now();
  const todos = completar(dados, pedidosVisiveis(dados, eu), eu, agora);
  const ativos = todos.filter(x => !['entregue', 'cancelado'].includes(x.item.etapa));
  const atrasados = porPrazo(ativos.filter(x => x.info.atrasado));
  const prontos = ativos.filter(x => x.info.pronto);
  const fora = ativos.filter(x => !x.item.interno && ['enviado', 'servico', 'pronto'].includes(x.item.etapa));
  const naLoja = ativos.filter(x => x.item.interno && x.item.etapa === 'servico');
  const nomeLoja = dados.lojas.find(l => l.id === eu.loja_id)?.nome ?? '';

  let titulo = '', sobre = nomeLoja, conteudo = null;
  if (eu.papel === 'vend') {
    const andamento = porPrazo(ativos.filter(x => !x.info.pronto));
    titulo = 'Meus pedidos';
    conteudo = <>
      <div className="grade-2"><Stat n={andamento.length} rotulo="Em andamento" tipo="laranja" {...botao('andamento')} /><Stat n={prontos.length} rotulo="Prontos para o cliente" tipo="verde" {...botao('prontos')} /><Stat n={atrasados.length} rotulo="Atrasados" tipo="alerta" {...botao('atrasados')} /></div>
      {filtro === 'atrasados' && !atrasados.length && <Secao titulo="Atrasados" itens={[]} vazio="Nenhum item atrasado." />}
      {ver('atrasados') && atrasados.length > 0 && <section className="secao">
        <h2>Atrasados <span className="contador">{atrasados.length}</span></h2>
        <p className="pequeno mudo" style={{ marginTop: -6 }}>Fale com a empresa e registre o follow-up no item. {atrasados.filter(x => !dados.followups.some(f => f.item_id === x.item.id)).length} ainda sem follow-up.</p>
        <div className="grade"><BotoesExportar itens={atrasados} />{atrasados.map(x => <LinhaItem key={x.item.id} x={x} mostrarPrestador />)}</div>
      </section>}
      {ver('prontos') && <Secao titulo="Prontos para o cliente" itens={prontos} vazio="Nenhum item pronto agora." acao aoAgir={avancar} />}
      {ver('andamento') && <Secao titulo="Em andamento" itens={filtro === 'andamento' ? andamento : andamento.filter(x => !x.info.atrasado)} vazio="Nada em andamento." mostrarPrestador />}
    </>;
  } else if (eu.papel === 'func') {
    titulo = 'Hoje na loja';
    conteudo = <>
      <div className="grade-2"><Stat n={fora.length} rotulo="Fora (lavanderia / oficina)" tipo="laranja" {...botao('fora')} /><Stat n={naLoja.length} rotulo="Em serviço na loja" tipo="neutro" {...botao('naLoja')} /><Stat n={prontos.length} rotulo="Prontos p/ entregar" tipo="verde" {...botao('prontos')} /><Stat n={atrasados.length} rotulo="Atrasados" tipo="alerta" {...botao('atrasados')} /></div>
      {filtro === 'fora' && <Secao titulo="Fora (lavanderia / oficina)" itens={porPrazo(fora)} vazio="Nada fora da loja agora." acao aoAgir={avancar} mostrarPrestador />}
      {filtro === 'atrasados' && <SecaoAtrasados itens={atrasados} acao aoAgir={avancar} />}
      {!filtro && <Secao titulo="Buscar no prestador" itens={fora.filter(x => x.item.etapa === 'pronto')} vazio="Nada pronto nos prestadores." acao aoAgir={avancar} mostrarPrestador />}
      {ver('naLoja') && <Secao titulo="Serviços na loja" itens={naLoja} vazio="Nenhum serviço na loja agora." acao aoAgir={avancar} />}
      {ver('prontos') && <Secao titulo="Prontos para entregar" itens={prontos} vazio="Nenhum item aguardando o cliente." />}
      {!filtro && <Secao titulo="Enviados hoje" itens={ativos.filter(x => dados.eventos.some(e => e.item_id === x.item.id && e.etapa === 'enviado' && mesmoDia(e.em, agora)))} vazio="Nada enviado hoje." mostrarPrestador />}
    </>;
  } else if (eu.papel === 'resp') {
    titulo = `Loja ${dados.lojas.find(l => l.id === eu.loja_id)?.curto ?? ''}`;
    conteudo = <>
      <div className="grade-2"><Stat n={fora.length} rotulo="Fora (lavanderia / oficina)" tipo="laranja" {...botao('fora')} /><Stat n={naLoja.length} rotulo="Em serviço na loja" tipo="neutro" {...botao('naLoja')} /><Stat n={prontos.length} rotulo="Prontos p/ entregar" tipo="verde" {...botao('prontos')} /><Stat n={atrasados.length} rotulo="Atrasados" tipo="alerta" {...botao('atrasados')} /></div>
      {!filtro && <Aprovacoes eu={eu} />}
      {filtro === 'fora' && <Secao titulo="Fora (lavanderia / oficina)" itens={porPrazo(fora)} vazio="Nada fora da loja agora." mostrarPrestador />}
      {filtro === 'naLoja' && <Secao titulo="Em serviço na loja" itens={naLoja} vazio="Nenhum serviço na loja agora." acao aoAgir={avancar} />}
      {ver('atrasados') && <SecaoAtrasados itens={atrasados} acao aoAgir={avancar} />}
      {ver('prontos') && <Secao titulo="Prontos para entregar" itens={prontos} vazio="Nenhum item aguardando o cliente." />}
    </>;
  } else if (eu.papel === 'mot') {
    const ret = ativos.filter(x => x.item.etapa === 'retirada'), ent = prontos.filter(x => x.pedido.logistica === 'motorista');
    titulo = 'Entregas'; sobre = 'Todas as lojas';
    conteudo = <>
      <div className="grade-2"><Stat n={ret.length} rotulo="Retiradas" tipo="laranja" {...botao('retiradas')} /><Stat n={ent.length} rotulo="Entregas" tipo="verde" {...botao('entregas')} /></div>
      {ver('retiradas') && <Secao titulo="Retirar na casa do cliente" itens={ret} vazio="Nenhuma retirada pendente." acao aoAgir={avancar} mostrarEndereco mostrarLoja />}
      {ver('entregas') && <Secao titulo="Entregar ao cliente" itens={ent} vazio="Nenhuma entrega pendente." acao aoAgir={avancar} mostrarEndereco mostrarLoja />}
    </>;
  } else {
    titulo = 'Visão geral'; sobre = 'Todas as lojas';
    const pend = dados.perfis.filter(u => u.status === 'pendente').length;
    conteudo = <>
      <section className="cartao" aria-label="Resumo de hoje">
        <div className="sobretitulo">Resumo de hoje · {fmtCurta(agora)}</div>
        <div className="grade-2">
          <div><div className="numero">{dados.pedidos.filter(p => mesmoDia(p.criado_em, agora)).length}</div><span className="pequeno">pedidos novos</span></div>
          <div><div className="numero">{dados.eventos.filter(e => e.etapa === 'recebido' && mesmoDia(e.em, agora)).length}</div><span className="pequeno">chegaram na loja</span></div>
          <div><div className="numero">{atrasados.length}</div><span className="pequeno">atrasados</span></div>
          <div><div className="numero">{pend}</div><span className="pequeno">cadastros pendentes</span></div>
        </div>
      </section>
      <section className="secao">
        <h2>Lojas</h2>
        <div className="grade">
          {dados.lojas.map(l => {
            const a = ativos.filter(x => x.pedido.loja_id === l.id), at = a.filter(x => x.info.atrasado).length;
            return (
              <button key={l.id} className="cartao" onClick={() => ir({ aba: 'pedidos', tela: 'principal', loja: l.id })}>
                <h3>{l.curto}</h3>
                <span className="pequeno">{a.length} em andamento · {a.filter(x => x.info.pronto).length} prontos</span>
                {at > 0 && <span className="tag forte" style={{ alignSelf: 'flex-start' }}>{at} atrasado{at > 1 ? 's' : ''}</span>}
              </button>
            );
          })}
        </div>
      </section>
      <Aprovacoes eu={eu} />
      <Secao titulo="Atrasados nas lojas" itens={atrasados} vazio="Nenhum item atrasado." mostrarLoja mostrarPrestador />
    </>;
  }

  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">{sobre}</div><h1>{titulo}</h1></div>
        <PilulaSinc />
      </div>
      {filtro && <div className="aviso-filtro pequeno mudo"><span>Mostrando só uma lista. Toque no contador de novo para ver tudo.</span><button type="button" onClick={() => setFiltro(null)}>Mostrar tudo</button></div>}
      <div className={filtro ? 'filtrando' : undefined}>{conteudo}</div>
      {janela}
    </>
  );
}
