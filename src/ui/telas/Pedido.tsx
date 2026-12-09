import { useState } from 'react';
import { app, uid, useApp } from '../../data/sincronizacao';
import { fmtCurta, fmtData, fmtDataHora, fmtDia, hojeISO, podeCancelar, podeFollowup, podeFotografar, prazoTexto, problemaPossivel, tituloItem } from '../../domain/regras';
import { ETAPAS, MOTIVOS, type MomentoOcorrencia, type Perfil } from '../../domain/tipos';
import { Campo, Chips, FotoItem, Icone, Janela, PilulaSinc, useNav, useToast, Vazio } from '../comum';
import { BotaoFoto, classeEtapa, completar, useAcoes, type ItemCompleto } from '../itens';
import { CartaoOcorrencia, fotosDo, JanelaProblema, momentoOc, ocorrenciasDo, TagProblema, textoTag } from '../retorno';

function JanelaFollowup({ x, eu, aoFechar }: { x: ItemCompleto; eu: Perfil; aoFechar: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ motivo: '', obs: '', data: hojeISO(), por: eu.nome, novo: '' });
  const [erro, setErro] = useState('');
  const salvar = () => {
    if (!f.motivo) return setErro('Escolha o motivo da demora.');
    if (!f.por.trim()) return setErro('Informe quem falou com a empresa.');
    if (!f.data) return setErro('Informe a data do contato.');
    if (f.novo && f.novo < f.data) return setErro('O novo prazo não pode ser anterior à data do contato.');
    void app.executar({ tipo: 'followup', followup: {
      id: uid(), item_id: x.item.id, data: f.data, por_nome: f.por.trim(), por_id: eu.id, motivo: f.motivo, obs: f.obs.trim(),
      novo_prazo: f.novo || null, criado_em: new Date().toISOString(),
    } });
    toast('Follow-up registrado');
    aoFechar();
  };
  return (
    <Janela titulo={`Follow-up · ${x.item.prestador}`} aoFechar={aoFechar}>
      <Campo rotulo="Motivo da demora"><Chips rotulo="Motivo" opcoes={MOTIVOS.map(m => ({ v: m, t: m }))} valor={f.motivo} aoMudar={v => { setF({ ...f, motivo: v }); setErro(''); }} /></Campo>
      <Campo rotulo="Observação"><textarea className="entrada" placeholder="O que a empresa informou" value={f.obs} onChange={e => setF({ ...f, obs: e.target.value })} /></Campo>
      <div className="duas">
        <Campo rotulo="Data do contato"><input className="entrada" type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Quem falou com a empresa"><input className="entrada" value={f.por} onChange={e => setF({ ...f, por: e.target.value })} /></Campo>
      </div>
      <Campo rotulo="Novo prazo (data prometida pela empresa)" ajuda="Se preencher, vira o prazo prometido deste item. Os indicadores continuam contando o atraso pelo prazo original.">
        <input className="entrada" type="date" min={f.data} value={f.novo} onChange={e => setF({ ...f, novo: e.target.value })} />
      </Campo>
      {erro && <div className="erro" role="alert">{erro}</div>}
      <div className="linha"><button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar follow-up</button></div>
    </Janela>
  );
}

export function PedidoDetalhe({ eu, pedidoId }: { eu: Perfil; pedidoId: string }) {
  const { dados } = useApp();
  const { ir } = useNav();
  const toast = useToast();
  const { avancar, registrar, janela } = useAcoes();
  const [followup, setFollowup] = useState<ItemCompleto | null>(null);
  const [problema, setProblema] = useState<{ x: ItemCompleto; momento: MomentoOcorrencia } | null>(null);
  const p = dados.pedidos.find(x => x.id === pedidoId);
  if (!p) return <><button className="btn btn-fantasma" onClick={() => ir({ tela: 'principal' })}><Icone nome="voltar" />Voltar</button><Vazio>Pedido não encontrado.</Vazio></>;
  const itens = completar(dados, [p], eu);
  const loja = dados.lojas.find(l => l.id === p.loja_id);
  const vendedor = dados.perfis.find(u => u.id === p.vendedor_id)?.nome ?? '';
  const fotografa = podeFotografar(p, eu); // fotos são do funcionário; o vendedor só vê

  return (
    <>
      <button className="btn btn-fantasma" onClick={() => ir({ tela: 'principal' })}><Icone nome="voltar" />Voltar</button>
      <div className="topo">
        <div>
          <div className="sobretitulo">{loja?.nome}</div>
          <h1>Pedido {p.numero}</h1>
          <div className="mudo pequeno">Vendedor {vendedor} · {p.logistica === 'motorista' ? 'Motorista retira e entrega' : 'Cliente leva e busca na loja'} · criado em {fmtCurta(p.criado_em)}</div>
        </div>
        <PilulaSinc />
      </div>
      <div className="cartao" style={{ maxWidth: 560 }}>
        <div className="rotulo">Cliente</div>
        <strong>{p.cliente_nome}</strong>
        {p.cliente_end && <span className="quebra">{p.cliente_end}</span>}
        <a className="btn btn-secundario" style={{ alignSelf: 'flex-start' }} href={`tel:${p.cliente_tel.replace(/\D/g, '')}`}><Icone nome="telefone" tam={16} />{p.cliente_tel}</a>
      </div>

      <section className="secao">
        <h2>Itens <span className="contador">{itens.length}</span></h2>
        <div className="lista">
          {itens.map(x => {
            const antes = fotosDo(dados, x.item.id, 'antes'), depois = fotosDo(dados, x.item.id, 'depois');
            const naEntrega = fotosDo(dados, x.item.id, 'entrega');
            const ocs = ocorrenciasDo(dados, x.item.id);
            const ocsVolta = ocs.filter(o => momentoOc(o) === 'volta'), ocsEntrega = ocs.filter(o => momentoOc(o) === 'entrega');
            const voltou = !x.item.interno && ['recebido', 'entregue'].includes(x.item.etapa);
            const podeProblema = problemaPossivel(x.item, p, eu);
            const hist = dados.eventos.filter(e => e.item_id === x.item.id).sort((a, b) => a.em.localeCompare(b.em));
            const fus = dados.followups.filter(f => f.item_id === x.item.id).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
            const cancelado = x.item.etapa === 'cancelado';
            return (
              <article key={x.item.id} className="cartao" style={{ gap: 12 }} aria-label={`Item ${tituloItem(dados, x.item)}`}>
                <div className="linha entre">
                  <div className="quebra"><h3>{x.item.lacre && <span className="lacre"><small>#</small>{x.item.lacre} </span>}{tituloItem(dados, x.item)}</h3></div>
                  <div className="linha" style={{ gap: 6 }}>
                    {[...new Set(ocs.map(textoTag))].map(t => <TagProblema key={t} texto={t} />)}
                    {x.info.atrasado && <span className="tag forte">Atrasado {x.info.diasAtraso} {x.info.diasAtraso > 1 ? 'dias' : 'dia'}</span>}
                    <span className={classeEtapa(x.item.etapa)}>{ETAPAS[x.item.etapa]}</span>
                  </div>
                </div>
                <div>{x.item.descricao}</div>
                <div className="duas">
                  <div className="cartao" style={{ background: 'var(--bg)' }}><span className="rotulo">Onde é feito</span><span className="quebra">{x.item.prestador}</span></div>
                  <div className="cartao" style={{ background: 'var(--bg)' }}>
                    <span className="rotulo">Prazo combinado</span>
                    <span>{x.info.prazo ? `até ${fmtData(x.info.prazo)}` : 'conta a partir do envio'} ({prazoTexto(x.item.prazo_dias, x.item.prazo_uteis)})</span>
                    {x.info.novoPrazo && <span style={{ color: 'var(--accent-700)', fontWeight: 700 }}>Prorrogado para {fmtDia(x.info.novoPrazo)}{x.info.novoPrazoVencido ? ' · já venceu' : ''}</span>}
                  </div>
                </div>
                {x.item.interno ? (
                  <div className="linha">
                    {antes.map(f => <FotoItem key={f.id} foto={f} />)}
                    {!antes.length && !fotografa && x.item.etapa === 'retirada' && <span className="pequeno mudo">Fotos tiradas pelo funcionário na coleta.</span>}
                    {!cancelado && fotografa && <BotaoFoto item={x.item} aoAdicionar={() => toast('Foto adicionada')} />}
                  </div>
                ) : (
                  <div className="duas">
                    <div className="lista" style={{ gap: 6 }}>
                      <span className="rotulo">Antes da lavagem</span>
                      <div className="linha">
                        {antes.map(f => <FotoItem key={f.id} foto={f} />)}
                        {!cancelado && !voltou && fotografa && <BotaoFoto item={x.item} aoAdicionar={() => toast('Foto adicionada')} />}
                        {!antes.length && voltou && <span className="pequeno mudo">Sem fotos.</span>}
                        {!antes.length && !fotografa && x.item.etapa === 'retirada' && <span className="pequeno mudo">Tiradas pelo funcionário na coleta.</span>}
                      </div>
                    </div>
                    <div className="lista" style={{ gap: 6 }}>
                      <span className="rotulo">Depois da lavagem</span>
                      <div className="linha">
                        {depois.map(f => <FotoItem key={f.id} foto={f} />)}
                        {voltou && !cancelado && fotografa && <BotaoFoto item={x.item} momento="depois" aoAdicionar={() => toast('Foto adicionada')} />}
                        {!voltou && !depois.length && <span className="pequeno mudo">Tiradas quando o item voltar da empresa.</span>}
                      </div>
                    </div>
                  </div>
                )}
                {naEntrega.length > 0 && (
                  <div className="lista" style={{ gap: 6 }}>
                    <span className="rotulo">Na entrega ao cliente</span>
                    <div className="linha">{naEntrega.map(f => <FotoItem key={f.id} foto={f} />)}</div>
                  </div>
                )}
                {ocsVolta.length > 0 && (
                  <div className="lista">
                    <div className="rotulo">Problema na volta da lavagem</div>
                    {ocsVolta.map(o => <CartaoOcorrencia key={o.id} x={x} oc={o} />)}
                  </div>
                )}
                {ocsEntrega.length > 0 && (
                  <div className="lista">
                    <div className="rotulo">Problema na entrega ao cliente</div>
                    {ocsEntrega.map(o => <CartaoOcorrencia key={o.id} x={x} oc={o} />)}
                  </div>
                )}
                {!cancelado && <div className="passos" aria-hidden="true">{x.info.etapas.map((e, i) => <div key={e} className={i < x.info.indice ? 'feito' : i === x.info.indice ? 'atual' : ''} />)}</div>}
                <div className="pequeno mudo">{cancelado ? 'Item cancelado' : x.info.proxima ? `Etapa ${x.info.indice + 1} de ${x.info.etapas.length} · próximo: ${ETAPAS[x.info.proxima]}` : 'Concluído'}</div>
                <div className="linha">
                  {x.info.pode && <button className="btn btn-primario" onClick={() => avancar(x)}>{x.info.acao}</button>}
                  {!x.info.pode && x.info.aguardando && <span className="pequeno mudo">{x.info.aguardando}</span>}
                  {podeFollowup(p, x.info, eu) && <button className="btn btn-secundario" onClick={() => setFollowup(x)}>Registrar follow-up</button>}
                  {podeProblema && <button className="btn btn-secundario" onClick={() => setProblema({ x, momento: podeProblema })}>{(podeProblema === 'entrega' ? ocsEntrega : ocsVolta).length ? 'Registrar outro problema' : podeProblema === 'entrega' ? 'Registrar problema na entrega' : 'Registrar problema'}</button>}
                  {podeCancelar(x.item, p, eu) && <button className="btn btn-fantasma" onClick={() => { if (window.confirm('Cancelar este item?')) { registrar(x, 'cancelado'); } }}>Cancelar item</button>}
                </div>

                <details>
                  <summary className="pequeno" style={{ cursor: 'pointer', fontWeight: 700 }}>Histórico ({hist.length})</summary>
                  <ul className="pequeno" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                    {hist.map(h => <li key={h.id}>{ETAPAS[h.etapa]} em {fmtDataHora(h.em)} por {h.por_nome}</li>)}
                  </ul>
                </details>

                {(fus.length > 0 || x.info.atrasado) && (
                  <div className="lista">
                    <div className="rotulo">Follow-up com a empresa</div>
                    {fus.length ? fus.map(f => (
                      <div key={f.id} className="cartao" style={{ background: 'var(--bg)', gap: 4 }}>
                        <div className="linha entre"><span className="tag laranja">{f.motivo}</span><span className="pequeno mudo">{fmtDia(f.data)} · {f.por_nome}</span></div>
                        <div>{f.obs || 'Sem observação.'}</div>
                        <div className="pequeno mudo">{f.novo_prazo ? `Novo prazo: ${fmtDia(f.novo_prazo)}` : 'Prazo não alterado.'}</div>
                      </div>
                    )) : <span className="pequeno mudo">Nenhum contato registrado com a empresa.</span>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
      {followup && <JanelaFollowup x={followup} eu={eu} aoFechar={() => setFollowup(null)} />}
      {problema && <JanelaProblema x={problema.x} momento={problema.momento} aoFechar={() => setProblema(null)} />}
      {janela}
    </>
  );
}
