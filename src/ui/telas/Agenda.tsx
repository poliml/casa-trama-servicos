import { useState } from 'react';
import { app, uid, useApp } from '../../data/sincronizacao';
import {
  CONFIG_PADRAO, duracaoDo, escolherCarro, fmtMin, horario, linkGoogleMaps, linkWaze, montarRota, ocupa, vagas, visitasDoTurno, type Vaga,
} from '../../domain/agenda';
import { fmtDia, hojeISO, pedidosVisiveis } from '../../domain/regras';
import {
  SITUACOES_VISITA, TIPOS_VISITA, TURNOS, type Carro, type ConfigLogistica, type Regiao, type Perfil, type SituacaoVisita, type TipoVisita, type Turno, type Visita,
} from '../../domain/tipos';
import { participaVisita, mensagensDa, naoLidas } from '../../domain/chat';
import { BotaoWhats, Campo, Chips, Icone, Janela, PilulaSinc, useNav, useToast, Vazio } from '../comum';
import { BotaoConversa, Conversa } from '../conversa';

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const somaDias = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); return hojeISO(new Date(y, m - 1, d + n, 12).getTime()); };
const rotuloDia = (iso: string, hoje: string) => {
  if (iso === hoje) return 'Hoje';
  if (iso === somaDias(hoje, 1)) return 'Amanhã';
  const [y, m, d] = iso.split('-').map(Number);
  return `${DIAS_SEMANA[new Date(y, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
};
const classeTipo = (t: TipoVisita) => (t === 'home_test' ? 'tag laranja' : t === 'entrega' ? 'tag verde' : 'tag');
const classeSituacao = (s: SituacaoVisita) => (s === 'feita' ? 'tag verde' : s === 'cancelada' ? 'tag contorno' : s === 'ausente' ? 'tag forte' : 'tag');

/** Barra de ocupação do turno: verde até 85%, terracota acima. */
function Ocupacao({ usado, cap, rotulo, nome }: { usado: number; cap: number; rotulo: string; nome?: boolean }) {
  const pct = Math.min(100, Math.round((100 * usado) / cap));
  const livre = cap - usado;
  return (
    <div className="ocupacao">
      <div className="barra" role="img" aria-label={`${rotulo}: ${fmtMin(usado)} de ${fmtMin(cap)}`}><div className={pct > 85 ? 'alerta' : ''} style={{ width: `${pct}%` }} /></div>
      <span className="pequeno mudo">{nome ? `${rotulo}: ` : ''}{fmtMin(usado)} de {fmtMin(cap)} · {livre >= 0 ? `livre ${fmtMin(livre)}` : `passou ${fmtMin(-livre)}`}</span>
    </div>
  );
}

// ---------- marcar visita ----------

interface Remarcar { visita: Visita }

function MarcarVisita({ eu, remarcar, aoFechar }: { eu: Perfil; remarcar: Remarcar | null; aoFechar: () => void }) {
  const { dados, online } = useApp();
  const toast = useToast();
  const cfg = dados.logistica ?? CONFIG_PADRAO;
  const hoje = hojeISO();
  const antiga = remarcar?.visita;
  const [tipo, setTipo] = useState<TipoVisita>(antiga?.tipo ?? 'coleta');
  const [pedidoId, setPedidoId] = useState(antiga?.pedido_id ?? '');
  const [loja, setLoja] = useState(antiga?.loja_id ?? eu.loja_id ?? dados.lojas[0]?.id ?? '');
  const [nome, setNome] = useState(antiga?.cliente_nome ?? '');
  const [tel, setTel] = useState(antiga?.cliente_tel ?? '');
  const [end, setEnd] = useState(antiga?.endereco ?? '');
  const [regiao, setRegiao] = useState(antiga?.regiao_id ?? '');
  const regioes = dados.regioes.filter(r => r.ativo || r.id === regiao).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const [data, setData] = useState(antiga && antiga.data >= hoje ? antiga.data : hoje);
  const [turno, setTurno] = useState<Turno | ''>('');
  const [encaixe, setEncaixe] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const podeEncaixar = eu.papel === 'admin' || eu.papel === 'resp';

  // pedidos que podem ter esta visita: coleta = itens aguardando coleta; entrega = itens prontos
  const peds = pedidosVisiveis(dados, eu).filter(p => {
    const its = dados.itens.filter(i => i.pedido_id === p.id);
    if (tipo === 'coleta') return its.some(i => i.etapa === 'retirada');
    if (tipo === 'entrega') return its.some(i => i.etapa === 'recebido' || (i.interno && i.etapa === 'pronto'));
    return false;
  }).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const escolherPedido = (id: string) => {
    setPedidoId(id);
    const p = dados.pedidos.find(x => x.id === id);
    if (p) { setNome(p.cliente_nome); setTel(p.cliente_tel); setEnd(p.cliente_end); setLoja(p.loja_id); }
  };

  const nova = { regiao_id: regiao || null, duracao_min: duracaoDo(tipo, cfg) };
  const ignorando = antiga ? { ...dados, visitas: dados.visitas.filter(v => v.id !== antiga.id) } : dados; // remarcar no mesmo turno não conta a antiga
  const turnos = (['manha', 'tarde'] as Turno[]).map(t => {
    const vs = vagas(ignorando, data, t, nova);
    return { t, vs, melhor: escolherCarro(vs) };
  });
  const escolhido = turnos.find(x => x.t === turno);
  const lotado = !!escolhido && !escolhido.melhor;

  const salvar = async () => {
    setErro('');
    if (!nome.trim() || !end.trim()) return setErro('Informe o cliente e o endereço.');
    if (!turno) return setErro('Escolha o turno.');
    if (data < hoje) return setErro('Essa data já passou.');
    if (lotado && !(podeEncaixar && encaixe.trim())) return setErro(podeEncaixar ? 'Turno lotado. Escreva o motivo do encaixe para marcar mesmo assim.' : 'Turno lotado. Escolha outro turno ou outro dia.');
    if (!online) return setErro('Sem internet. Marcar visita precisa de conexão para conferir a vaga.');
    setSalvando(true);
    try {
      await app.reservarVisita({
        id: uid(), tipo, pedido_id: tipo === 'home_test' ? null : pedidoId || null, loja_id: loja, cliente_nome: nome.trim(), cliente_tel: tel.trim(), endereco: end.trim(),
        regiao_id: regiao || null, data, turno, duracao_min: duracaoDo(tipo, cfg), situacao: 'marcada', obs: obs.trim(),
        encaixe_motivo: lotado ? encaixe.trim() : null, criado_por: eu.id, criado_por_nome: eu.nome, criado_em: new Date().toISOString(),
      }, lotado ? encaixe.trim() : null);
      if (antiga) await app.executar({ tipo: 'visita_situacao', id: antiga.id, situacao: 'cancelada', nota: `remarcada para ${fmtDia(data)} (${TURNOS[turno].toLowerCase()})`, por_nome: eu.nome });
      toast(antiga ? 'Visita remarcada' : 'Visita marcada');
      aoFechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally { setSalvando(false); }
  };

  return (
    <Janela titulo={antiga ? 'Remarcar visita' : 'Marcar visita'} aoFechar={aoFechar}>
      <Campo rotulo="Tipo"><Chips<TipoVisita> rotulo="Tipo de visita" opcoes={(['coleta', 'entrega', 'home_test'] as TipoVisita[]).map(v => ({ v, t: TIPOS_VISITA[v] }))} valor={tipo} aoMudar={v => { setTipo(v); setPedidoId(''); }} /></Campo>
      {tipo !== 'home_test' && (
        <Campo rotulo="Pedido (opcional)" ajuda={peds.length ? 'Escolha para preencher cliente e endereço.' : tipo === 'coleta' ? 'Nenhum pedido com item aguardando coleta.' : 'Nenhum pedido com item pronto para entregar.'}>
          <select className="entrada" value={pedidoId} onChange={e => escolherPedido(e.target.value)} aria-label="Pedido">
            <option value="">Sem pedido</option>
            {peds.map(p => <option key={p.id} value={p.id}>Nº {p.numero} · {p.cliente_nome}</option>)}
          </select>
        </Campo>
      )}
      {eu.papel === 'admin' && !pedidoId && (
        <Campo rotulo="Loja"><Chips rotulo="Loja" opcoes={dados.lojas.map(l => ({ v: l.id, t: l.curto }))} valor={loja} aoMudar={setLoja} /></Campo>
      )}
      <div className="duas">
        <Campo rotulo="Cliente"><input className="entrada" value={nome} onChange={e => setNome(e.target.value)} aria-label="Nome do cliente" /></Campo>
        <Campo rotulo="Telefone"><input className="entrada" inputMode="tel" value={tel} onChange={e => setTel(e.target.value)} aria-label="Telefone do cliente" /></Campo>
      </div>
      <Campo rotulo="Endereço" ajuda="Rua, número, bairro e cidade.">
        <input className="entrada" value={end} onChange={e => setEnd(e.target.value)} aria-label="Endereço" />
      </Campo>
      <Campo rotulo="Região" ajuda={regiao ? `Estrada estimada: ${fmtMin(dados.regioes.find(r => r.id === regiao)?.min_base ?? cfg.min_sem_regiao)} da base até lá.` : `Sem região, cada trecho conta ${cfg.min_sem_regiao} min de estrada.`}>
        <select className="entrada" value={regiao} onChange={e => setRegiao(e.target.value)} aria-label="Região">
          <option value="">Não sei / outra</option>
          {regioes.map(r => <option key={r.id} value={r.id}>{r.nome}</option>)}
        </select>
      </Campo>
      <Campo rotulo="Dia">
        <input type="date" className="entrada" value={data} min={hoje} onChange={e => { setData(e.target.value); setTurno(''); }} aria-label="Dia da visita" />
      </Campo>
      <div className="campo">
        <span className="rotulo">Turno</span>
        <div className="turnos" role="radiogroup" aria-label="Turno">
          {turnos.map(({ t, vs, melhor }) => (
            <button key={t} type="button" role="radio" aria-checked={turno === t} className={`cartao turno-opcao${turno === t ? ' ativo' : ''}${melhor ? '' : ' lotado'}`}
              disabled={!melhor && !podeEncaixar} onClick={() => setTurno(t)}>
              <strong>{TURNOS[t]} <span className="pequeno mudo">· saída {t === 'manha' ? cfg.inicio_manha : cfg.inicio_tarde}</span></strong>
              {melhor
                ? <span className="pequeno">Vai no {melhor.carro.nome}, que fica com {fmtMin(melhor.comNova)} de {fmtMin(melhor.cap)}</span>
                : <span className="pequeno erro">Lotado{podeEncaixar ? ': só com encaixe' : ''}</span>}
              {vs.map(v => <Ocupacao key={v.carro.id} nome usado={v.usado} cap={v.cap} rotulo={v.carro.nome} />)}
            </button>
          ))}
        </div>
        {!dados.carros.some(c => c.ativo) && <span className="pequeno erro">Nenhum carro ativo. O administrador cadastra os carros em Base e carros.</span>}
      </div>
      {lotado && podeEncaixar && (
        <Campo rotulo="Motivo do encaixe" ajuda="O turno passa do tempo dos carros. O encaixe fica registrado com o seu nome.">
          <input className="entrada" value={encaixe} onChange={e => setEncaixe(e.target.value)} aria-label="Motivo do encaixe" />
        </Campo>
      )}
      <Campo rotulo="Observação (opcional)"><input className="entrada" value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: portão azul, ligar antes" aria-label="Observação" /></Campo>
      {erro && <div className="erro" role="alert">{erro}</div>}
      <div className="linha">
        <button type="button" className="btn btn-primario" onClick={() => void salvar()} disabled={salvando}>{salvando ? 'Marcando…' : antiga ? 'Remarcar' : 'Marcar visita'}</button>
        <button type="button" className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
      </div>
    </Janela>
  );
}

// ---------- base, carros e tempos (administrador) ----------

function Configurar({ aoFechar }: { aoFechar: () => void }) {
  const { dados } = useApp();
  const toast = useToast();
  const [cfg, setCfg] = useState<ConfigLogistica>(dados.logistica ?? CONFIG_PADRAO);
  const [carros, setCarros] = useState<Carro[]>(dados.carros.length ? dados.carros : []);
  const [regioes, setRegioes] = useState<Regiao[]>(dados.regioes);
  const motoristas = dados.perfis.filter(p => p.papel === 'mot' && p.status === 'ativo');
  const num = (v: string, min = 1) => Math.max(min, parseInt(v, 10) || min);
  const salvar = async () => {
    await app.executar({ tipo: 'logistica', config: cfg });
    for (const c of carros) {
      const antes = dados.carros.find(x => x.id === c.id);
      if (JSON.stringify(antes) !== JSON.stringify(c)) await app.executar({ tipo: 'carro', carro: { ...c, nome: c.nome.trim() || 'Carro' } });
    }
    for (const r of regioes) {
      const antes = dados.regioes.find(x => x.id === r.id);
      if (r.nome.trim() && JSON.stringify(antes) !== JSON.stringify(r)) await app.executar({ tipo: 'regiao', regiao: { ...r, nome: r.nome.trim() } });
    }
    toast('Agenda configurada');
    aoFechar();
  };
  const muda = (id: string, p: Partial<Carro>) => setCarros(cs => cs.map(c => (c.id === id ? { ...c, ...p } : c)));
  return (
    <Janela titulo="Base, carros e regiões" aoFechar={aoFechar}>
      <Campo rotulo="Endereço da base" ajuda="De onde os carros saem e para onde voltam.">
        <input className="entrada" value={cfg.base_end} onChange={e => setCfg({ ...cfg, base_end: e.target.value })} aria-label="Endereço da base" />
      </Campo>
      <div className="duas">
        <Campo rotulo="Saída da manhã"><input type="time" className="entrada" value={cfg.inicio_manha} onChange={e => setCfg({ ...cfg, inicio_manha: e.target.value || '08:00' })} /></Campo>
        <Campo rotulo="Saída da tarde"><input type="time" className="entrada" value={cfg.inicio_tarde} onChange={e => setCfg({ ...cfg, inicio_tarde: e.target.value || '13:30' })} /></Campo>
      </div>
      <div className="duas">
        <Campo rotulo="Coleta (min)"><input className="entrada" inputMode="numeric" value={cfg.min_coleta} onChange={e => setCfg({ ...cfg, min_coleta: num(e.target.value) })} /></Campo>
        <Campo rotulo="Entrega (min)"><input className="entrada" inputMode="numeric" value={cfg.min_entrega} onChange={e => setCfg({ ...cfg, min_entrega: num(e.target.value) })} /></Campo>
        <Campo rotulo="Home test (min)"><input className="entrada" inputMode="numeric" value={cfg.min_home_test} onChange={e => setCfg({ ...cfg, min_home_test: num(e.target.value) })} /></Campo>
        <Campo rotulo="Entre paradas da mesma região (min)"><input className="entrada" inputMode="numeric" value={cfg.min_mesma_regiao} onChange={e => setCfg({ ...cfg, min_mesma_regiao: num(e.target.value, 0) })} /></Campo>
        <Campo rotulo="Parada sem região (min)" ajuda="Estrada de ida e de volta quando o vendedor não escolhe a região."><input className="entrada" inputMode="numeric" value={cfg.min_sem_regiao} onChange={e => setCfg({ ...cfg, min_sem_regiao: num(e.target.value, 0) })} /></Campo>
      </div>
      <h3>Regiões</h3>
      <span className="pequeno mudo">Tempo de carro da base até cada região. Entre duas regiões diferentes, o app usa o maior dos dois tempos.</span>
      {regioes.map(r => (
        <div key={r.id} className="duas regiao-linha">
          <Campo rotulo="Região"><input className="entrada" value={r.nome} onChange={e => setRegioes(rs => rs.map(x => (x.id === r.id ? { ...x, nome: e.target.value } : x)))} aria-label="Nome da região" /></Campo>
          <Campo rotulo="Da base (min)"><input className="entrada" inputMode="numeric" value={r.min_base} onChange={e => setRegioes(rs => rs.map(x => (x.id === r.id ? { ...x, min_base: num(e.target.value) } : x)))} aria-label={`Minutos da base até ${r.nome}`} /></Campo>
        </div>
      ))}
      <button type="button" className="link-avancada" onClick={() => setRegioes(rs => [...rs, { id: uid(), nome: '', min_base: 20, ativo: true }])}>Adicionar região</button>
      <h3>Carros</h3>
      {carros.map(c => (
        <div key={c.id} className="cartao" style={{ gap: 10 }}>
          <div className="duas">
            <Campo rotulo="Nome"><input className="entrada" value={c.nome} onChange={e => muda(c.id, { nome: e.target.value })} aria-label="Nome do carro" /></Campo>
            <Campo rotulo="Motorista">
              <select className="entrada" value={c.motorista_id ?? ''} onChange={e => muda(c.id, { motorista_id: e.target.value || null })} aria-label="Motorista do carro">
                <option value="">Sem motorista fixo</option>
                {motoristas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Tempo de manhã (min)"><input className="entrada" inputMode="numeric" value={c.min_manha} onChange={e => muda(c.id, { min_manha: num(e.target.value) })} /></Campo>
            <Campo rotulo="Tempo à tarde (min)"><input className="entrada" inputMode="numeric" value={c.min_tarde} onChange={e => muda(c.id, { min_tarde: num(e.target.value) })} /></Campo>
          </div>
          <label className="linha pequeno" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={c.ativo} onChange={e => muda(c.id, { ativo: e.target.checked })} /><span>Ativo (desmarque se o carro estiver parado)</span></label>
        </div>
      ))}
      <button type="button" className="link-avancada" onClick={() => setCarros(cs => [...cs, { id: uid(), nome: `Carro ${cs.length + 1}`, motorista_id: null, min_manha: 240, min_tarde: 240, ativo: true }])}>Adicionar carro</button>
      <div className="linha">
        <button type="button" className="btn btn-primario" onClick={() => void salvar()}>Salvar</button>
        <button type="button" className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
      </div>
    </Janela>
  );
}

// ---------- rota de um carro no turno ----------

function RotaCarro({ eu, carro, data, turno, vaga, aoRemarcar, aoConversar }: { eu: Perfil; carro: Carro; data: string; turno: Turno; vaga: Vaga; aoRemarcar: (v: Visita) => void; aoConversar: (v: Visita) => void }) {
  const { dados } = useApp();
  const { ir } = useNav();
  const toast = useToast();
  const cfg = dados.logistica ?? CONFIG_PADRAO;
  const todas = dados.visitas.filter(v => v.carro_id === carro.id && v.data === data && v.turno === turno);
  const rota = montarRota(visitasDoTurno(dados, carro.id, data, turno), dados.regioes, cfg);
  const canceladas = todas.filter(v => !ocupa(v));
  const inicio = turno === 'manha' ? cfg.inicio_manha : cfg.inicio_tarde;
  const maps = linkGoogleMaps(rota, cfg);
  const motorista = dados.perfis.find(p => p.id === carro.motorista_id);
  const pedido = (id: string | null) => (id ? dados.pedidos.find(p => p.id === id) : undefined);
  const mesmaLoja = (v: Visita) => v.loja_id === eu.loja_id;
  const podeConfirmar = (v: Visita) => eu.papel === 'admin' || eu.papel === 'mot' || ((eu.papel === 'resp' || eu.papel === 'func') && mesmaLoja(v));
  const podeCancelar = (v: Visita) => eu.papel === 'admin' || (eu.papel === 'resp' && mesmaLoja(v))
    || (eu.papel === 'vend' && (v.criado_por === eu.id || pedido(v.pedido_id)?.vendedor_id === eu.id));
  const mudar = (v: Visita, situacao: SituacaoVisita, nota = '') => {
    void app.executar({ tipo: 'visita_situacao', id: v.id, situacao, nota, por_nome: eu.nome });
    toast(situacao === 'feita' ? 'Visita feita' : situacao === 'ausente' ? 'Cliente ausente registrado' : 'Visita cancelada');
  };

  return (
    <div className="cartao rota">
      <div className="linha entre">
        <div><strong>{carro.nome}</strong>{motorista && <span className="pequeno mudo"> · {motorista.nome}</span>}</div>
        <span className="pequeno mudo">{rota.paradas.length} {rota.paradas.length === 1 ? 'parada' : 'paradas'}</span>
      </div>
      <Ocupacao usado={vaga.usado} cap={vaga.cap} rotulo={carro.nome} />
      {rota.paradas.length > 0 ? <>
        <span className="pequeno mudo">
          Saída {inicio} · volta à base por volta de {horario(inicio, rota.total)} · {fmtMin(rota.estrada)} de estrada
          {rota.semRegiao > 0 && ` · ${rota.semRegiao} parada(s) sem região: ${cfg.min_sem_regiao} min de estrada cada trecho`}
        </span>
        <ol className="paradas">
          {rota.paradas.map((v, i) => {
            const p = pedido(v.pedido_id);
            const loja = dados.lojas.find(l => l.id === v.loja_id)?.curto;
            return (
              <li key={v.id} className={`parada ${v.situacao}`}>
                <div className="parada-num" aria-hidden="true">{i + 1}</div>
                <div className="parada-corpo">
                  <div className="linha entre">
                    <span className="parada-hora">{horario(inicio, rota.chegadas[i])}</span>
                    <span className="linha" style={{ gap: 6 }}><span className={classeTipo(v.tipo)}>{TIPOS_VISITA[v.tipo]}</span>{v.situacao !== 'marcada' && <span className={classeSituacao(v.situacao)}>{SITUACOES_VISITA[v.situacao]}</span>}</span>
                  </div>
                  <strong className="quebra">{v.cliente_nome}</strong>
                  <span className="pequeno quebra">{v.endereco}{v.regiao_id ? <span className="mudo"> · {dados.regioes.find(r => r.id === v.regiao_id)?.nome}</span> : ''}</span>
                  <span className="pequeno mudo">{[loja, p ? `Pedido ${p.numero}` : '', `${v.duracao_min} min`, v.encaixe_motivo ? `Encaixe: ${v.encaixe_motivo}` : '', `marcado por ${v.criado_por_nome || '—'}`].filter(Boolean).join(' · ')}</span>
                  {v.obs && <span className="pequeno obs">{v.obs}</span>}
                  <div className="linha acoes-parada">
                    {v.situacao === 'marcada' && podeConfirmar(v) && <>
                      <button type="button" className="btn btn-verde" onClick={() => mudar(v, 'feita')}>Feita</button>
                      <button type="button" className="btn btn-secundario" onClick={() => mudar(v, 'ausente')}>Cliente ausente</button>
                    </>}
                    {participaVisita(eu, v, dados) && <BotaoConversa eu={eu} visita={v} aoAbrir={() => aoConversar(v)} />}
                    <a className="btn btn-fantasma" href={linkWaze(v)} target="_blank" rel="noreferrer">Waze</a>
                    {v.cliente_tel && <BotaoWhats tel={v.cliente_tel} cliente={v.cliente_nome} lojaId={v.loja_id} pedido={p?.numero} assunto={`${v.tipo === 'home_test' ? 'o home test marcado' : `a ${TIPOS_VISITA[v.tipo].toLowerCase()} marcada`} para ${fmtDia(v.data).slice(0, 5)} (${TURNOS[v.turno].toLowerCase()})`} />}
                    {p && <button type="button" className="btn btn-fantasma" onClick={() => ir({ tela: 'pedido', pedidoId: p.id })}>Ver pedido</button>}
                    {v.situacao !== 'feita' && podeCancelar(v) && eu.papel !== 'mot' && <button type="button" className="btn btn-fantasma" onClick={() => aoRemarcar(v)}>Remarcar</button>}
                    {v.situacao === 'marcada' && podeCancelar(v) && <button type="button" className="btn btn-fantasma" onClick={() => mudar(v, 'cancelada')}>Cancelar</button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {maps && <a className="btn btn-primario" href={maps} target="_blank" rel="noreferrer"><Icone nome="mapa" tam={16} />Abrir rota no Google Maps</a>}
        {rota.paradas.length > 9 && <span className="pequeno mudo">O Google Maps abre as 9 primeiras paradas; as outras seguem pela lista.</span>}
      </> : <span className="pequeno mudo">Nenhuma visita neste turno.</span>}
      {canceladas.length > 0 && <span className="pequeno mudo">{canceladas.length} cancelada(s) neste turno.</span>}
    </div>
  );
}

// ---------- tela ----------

export function Agenda({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const hoje = hojeISO();
  const [dia, setDia] = useState(hoje);
  const [marcando, setMarcando] = useState<Remarcar | null | 'nova'>(null);
  const [configurando, setConfigurando] = useState(false);
  const [conversa, setConversa] = useState<string | null>(null);
  const aberta = conversa ? dados.visitas.find(v => v.id === conversa) : undefined;
  // visitas com mensagem nova, de qualquer dia (a mais recente primeiro)
  const comNovas = dados.visitas.filter(v => naoLidas(dados, eu, v.id) > 0)
    .sort((a, b) => (mensagensDa(dados, b.id).at(-1)?.criado_em ?? '').localeCompare(mensagensDa(dados, a.id).at(-1)?.criado_em ?? ''));
  const cfg = dados.logistica ?? CONFIG_PADRAO;
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(hoje, i));
  const meus = dados.carros.filter(c => c.ativo && c.motorista_id === eu.id);
  const [soMeu, setSoMeu] = useState(eu.papel === 'mot' && meus.length > 0);
  const carros = dados.carros.filter(c => c.ativo && (!soMeu || c.motorista_id === eu.id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const podeMarcar = eu.papel !== 'mot';
  const doDia = dados.visitas.filter(v => v.data === dia && ocupa(v));
  const semana = (iso: string) => dados.visitas.filter(v => v.data === iso && ocupa(v)).length;

  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">{eu.papel === 'mot' ? 'Coletas, entregas e home test' : 'Logística dos carros'}</div><h1>{eu.papel === 'mot' ? 'Minha rota' : 'Agenda'}</h1></div>
        <div className="linha"><PilulaSinc />{podeMarcar && <button className="btn btn-primario" onClick={() => setMarcando('nova')}><Icone nome="mais" tam={18} />Marcar visita</button>}</div>
      </div>
      <div className="formulario" style={{ gap: 12 }}>
        <div className="periodo">
          <span className="pequeno mudo">Dia</span>
          <div className="chips" role="group" aria-label="Dia">
            {dias.map(d => (
              <button key={d} type="button" className={`chip${dia === d ? ' ativo' : ''}`} aria-pressed={dia === d} onClick={() => setDia(d)}>
                {rotuloDia(d, hoje)}{semana(d) > 0 && <span className="chip-num">{semana(d)}</span>}
              </button>
            ))}
            <input type="date" className="entrada data-chip" value={dia} onChange={e => e.target.value && setDia(e.target.value)} aria-label="Outro dia" />
          </div>
        </div>
        {meus.length > 0 && <Chips rotulo="Carros" opcoes={[{ v: 'meu', t: 'Só o meu carro' }, { v: 'todos', t: 'Todos os carros' }]} valor={soMeu ? 'meu' : 'todos'} aoMudar={v => setSoMeu(v === 'meu')} />}
        {eu.papel === 'admin' && <button type="button" className="link-avancada" onClick={() => setConfigurando(true)}>Base, carros e regiões</button>}
        {comNovas.length > 0 && (
          <div className="cartao destaque mensagens-novas">
            <strong className="linha" style={{ gap: 6 }}><Icone nome="conversa" tam={18} />Mensagens novas</strong>
            {comNovas.slice(0, 5).map(v => {
              const ult = mensagensDa(dados, v.id).filter(m => m.autor_id !== eu.id).at(-1)!;
              return (
                <button key={v.id} type="button" className="linha-nova" onClick={() => { setDia(v.data); setConversa(v.id); }}>
                  <span><strong>{v.cliente_nome}</strong> <span className="pequeno mudo">· {rotuloDia(v.data, hoje)}, {TURNOS[v.turno].toLowerCase()}</span><br />
                    <span className="pequeno">{ult.autor_nome}: {ult.texto || 'enviou uma foto'}</span></span>
                  <span className="selo-inline">{naoLidas(dados, eu, v.id)}</span>
                </button>
              );
            })}
          </div>
        )}
        {!dados.regioes.length && <div className="cartao destaque pequeno">Nenhuma região cadastrada: cada trecho conta {cfg.min_sem_regiao} min de estrada. {eu.papel === 'admin' ? 'Cadastre as regiões em "Base, carros e regiões".' : 'Peça ao administrador para cadastrar as regiões.'}</div>}
      </div>
      <p className="pequeno mudo" style={{ marginTop: 14 }}>
        {fmtDia(dia)} · {doDia.length} {doDia.length === 1 ? 'visita' : 'visitas'}. O limite de cada carro é o tempo do turno: visitas mais estrada (pela região), saindo da base e voltando. Turno lotado não aceita mais visitas.
      </p>
      {(['manha', 'tarde'] as Turno[]).map(t => {
        const vs = vagas(dados, dia, t);
        return (
          <section key={t} className="secao">
            <h2>{TURNOS[t]} <span className="contador">saída {t === 'manha' ? cfg.inicio_manha : cfg.inicio_tarde}</span></h2>
            {carros.length ? <div className="grade rotas">
              {carros.map(c => <RotaCarro key={c.id} eu={eu} carro={c} data={dia} turno={t} vaga={vs.find(v => v.carro.id === c.id)!} aoRemarcar={v => setMarcando({ visita: v })} aoConversar={v => setConversa(v.id)} />)}
            </div> : <div className="grade"><Vazio>Nenhum carro ativo.</Vazio></div>}
          </section>
        );
      })}
      {marcando && <MarcarVisita eu={eu} remarcar={marcando === 'nova' ? null : marcando} aoFechar={() => setMarcando(null)} />}
      {configurando && <Configurar aoFechar={() => setConfigurando(false)} />}
      {aberta && <Conversa eu={eu} visita={aberta} aoFechar={() => setConversa(null)} />}
    </>
  );
}

