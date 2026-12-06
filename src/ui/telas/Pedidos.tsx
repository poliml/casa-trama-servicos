import { useState } from 'react';
import { useApp } from '../../data/sincronizacao';
import { fmtCurta, pedidosVisiveis, tituloItem } from '../../domain/regras';
import { ETAPAS, type Perfil } from '../../domain/tipos';
import { Chips, Icone, PilulaSinc, useNav, Vazio } from '../comum';
import { classeEtapa, completar } from '../itens';

type Filtro = 'andamento' | 'prontos' | 'atrasados' | 'entregues' | 'todos';

export function Pedidos({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const { nav, ir } = useNav();
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('andamento');
  const [loja, setLoja] = useState(nav.loja ?? 'todas');
  const admin = eu.papel === 'admin';
  const visiveis = pedidosVisiveis(dados, eu);
  const itens = completar(dados, visiveis, eu);
  const busca = q.trim().toLowerCase();
  const cartoes = visiveis
    .filter(p => !admin || loja === 'todas' || p.loja_id === loja)
    .map(p => {
      const xs = itens.filter(x => x.pedido.id === p.id);
      return {
        p, xs,
        concluido: xs.every(x => ['entregue', 'cancelado'].includes(x.item.etapa)),
        atrasado: xs.some(x => x.info.atrasado),
        pronto: xs.some(x => x.info.pronto),
      };
    })
    .filter(({ p, xs }) => !busca || [p.numero, p.cliente_nome, ...xs.map(x => `${x.item.lacre} ${x.item.descricao} ${x.item.prestador}`)].join(' ').toLowerCase().includes(busca))
    .filter(c => filtro === 'todos' || (filtro === 'andamento' ? !c.concluido : filtro === 'prontos' ? c.pronto : filtro === 'atrasados' ? c.atrasado : c.concluido))
    .sort((a, b) => b.p.criado_em.localeCompare(a.p.criado_em));
  const nome = (id: string) => dados.perfis.find(u => u.id === id)?.nome ?? '';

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
        {admin && <Chips rotulo="Loja" opcoes={[{ v: 'todas', t: 'Todas' }, ...dados.lojas.map(l => ({ v: l.id, t: l.curto }))]} valor={loja} aoMudar={setLoja} />}
        <Chips<Filtro> rotulo="Situação" opcoes={[{ v: 'andamento', t: 'Em andamento' }, { v: 'prontos', t: 'Prontos' }, { v: 'atrasados', t: 'Atrasados' }, { v: 'entregues', t: 'Entregues' }, { v: 'todos', t: 'Todos' }]} valor={filtro} aoMudar={setFiltro} />
      </div>
      <div className="grade" style={{ marginTop: 18 }}>
        {cartoes.length ? cartoes.map(({ p, xs, atrasado }) => (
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
        )) : <Vazio>Nenhum pedido com esse filtro ou busca.</Vazio>}
      </div>
    </>
  );
}
