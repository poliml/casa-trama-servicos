import { useApp } from '../../data/sincronizacao';
import { indicadores } from '../../domain/indicadores';
import { completar, BotoesExportar, LinhaItem } from '../itens';
import { PilulaSinc, Rolagem, Vazio } from '../comum';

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
  const ind = indicadores(dados, dados.pedidos);
  const atrasados = completar(dados, dados.pedidos, null).filter(x => x.info.atrasado).sort((a, b) => b.info.diasAtraso - a.info.diasAtraso);
  const semFollowup = atrasados.filter(x => !dados.followups.some(f => f.item_id === x.item.id));
  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">Qualidade do serviço</div><h1>Painel</h1></div>
        <PilulaSinc />
      </div>
      <div className="grade-2">
        <div className="cartao"><span className="pequeno mudo">Tempo médio</span><span className="numero">{ind.tempoMedio}<span className="pequeno mudo"> dias</span></span></div>
        <div className="cartao"><span className="pequeno mudo">Concluídos no prazo</span><span className="numero">{ind.noPrazo}</span></div>
        <div className="cartao"><span className="pequeno mudo">Em andamento</span><span className="numero">{ind.emAndamento}</span></div>
        <div className="cartao"><span className="pequeno mudo">Atrasados agora</span><span className="numero" style={{ color: 'var(--accent-700)' }}>{atrasados.length}</span></div>
      </div>
      <p className="pequeno mudo">Tempo contado do envio (ou do início do serviço na loja) até o item voltar pronto. O atraso usa o prazo original combinado com a empresa; prorrogações registradas em follow-up não mudam estes números.</p>

      <section className="secao">
        <h2>Mês a mês</h2>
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

      <Grupos titulo="Por loja" grupos={ind.porLoja} />
      <Grupos titulo="Por empresa" grupos={ind.porEmpresa} />
      <Grupos titulo="Por vendedor" grupos={ind.porVendedor} />

      <section className="secao">
        <h2>Motivos dos atrasos</h2>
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
