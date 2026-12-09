import { useRef, useState } from 'react';
import { app, uid, useApp } from '../data/sincronizacao';
import { baixar, csv, planilhaXlsx, relatorioPdf } from '../domain/exportar';
import { faltamFotos, fmtData, fmtDia, FOTOS_MINIMAS, hojeISO, infoItem, nomeCurto, tituloItem, type InfoItem } from '../domain/regras';
import { linkTel } from '../domain/regras';
import { ETAPAS, type Dados, type Etapa, type Item, type Momento, type Pedido, type Perfil } from '../domain/tipos';
import { FotoItem, Icone, Janela, reduzirFoto, useNav, useToast } from './comum';
import { JanelaEntrega, JanelaRecebido } from './retorno';

export interface ItemCompleto { item: Item; pedido: Pedido; info: InfoItem }

/** Todos os itens dos pedidos dados, com prazo e situação calculados. */
export function completar(dados: Dados, pedidos: Pedido[], eu: Perfil | null, agora = Date.now()): ItemCompleto[] {
  return dados.itens.flatMap(item => {
    const pedido = pedidos.find(p => p.id === item.pedido_id);
    if (!pedido) return [];
    return [{ item, pedido, info: infoItem(item, pedido, dados.eventos.filter(e => e.item_id === item.id), dados.followups.filter(f => f.item_id === item.id), eu, agora) }];
  });
}

export const classeEtapa = (e: Etapa) => (['pronto', 'recebido'].includes(e) ? 'tag verde' : ['enviado', 'servico'].includes(e) ? 'tag laranja' : e === 'cancelado' ? 'tag contorno' : 'tag');

/** Registra a próxima etapa (ou abre a confirmação de coleta, de volta da lavagem ou de entrega, com fotos). */
export function useAcoes() {
  const { perfil, dados } = useApp();
  const toast = useToast();
  const [retirada, setRetirada] = useState<ItemCompleto | null>(null);
  const [volta, setVolta] = useState<ItemCompleto | null>(null);
  const [entrega, setEntrega] = useState<ItemCompleto | null>(null);
  function registrar(x: ItemCompleto, etapa: Etapa) {
    if (!perfil) return;
    void app.executar({ tipo: 'evento', evento: { id: uid(), item_id: x.item.id, etapa, em: new Date().toISOString(), por_nome: perfil.nome, por_id: perfil.id } });
    const vend = dados.perfis.find(p => p.id === x.pedido.vendedor_id)?.nome;
    toast(etapa === 'recebido' || (etapa === 'pronto' && x.item.interno) ? `${ETAPAS[etapa]} · ${vend ?? 'o vendedor'} será avisado(a)` : `${nomeCurto(dados, x.item)} · ${ETAPAS[etapa]}`);
  }
  const avancar = (x: ItemCompleto) => {
    if (x.item.etapa === 'retirada') setRetirada(x);
    else if (x.info.proxima === 'recebido') setVolta(x);
    else if (x.info.proxima === 'entregue') setEntrega(x);
    else if (x.info.proxima) registrar(x, x.info.proxima);
  };
  const janela = (retirada && <JanelaRetirada x={retirada} aoFechar={() => setRetirada(null)} aoConfirmar={() => { registrar(retirada, retirada.info.proxima!); setRetirada(null); }} />)
    || (volta && <JanelaRecebido x={volta} aoFechar={() => setVolta(null)} aoConfirmar={() => { registrar(volta, 'recebido'); setVolta(null); }} />)
    || (entrega && <JanelaEntrega x={entrega} aoFechar={() => setEntrega(null)} aoEntregar={() => { registrar(entrega, 'entregue'); setEntrega(null); }} />);
  return { avancar, registrar, janela };
}

/** Conferência do item na coleta: o funcionário (ou o motorista, na casa do cliente) tira as fotos "antes" e confirma. */
function JanelaRetirada({ x, aoFechar, aoConfirmar }: { x: ItemCompleto; aoFechar: () => void; aoConfirmar: () => void }) {
  const { dados } = useApp();
  const [erro, setErro] = useState('');
  const fotos = dados.fotos.filter(f => f.item_id === x.item.id && (f.momento ?? 'antes') === 'antes');
  const confirmar = () => {
    const faltam = faltamFotos(fotos.length);
    if (faltam) return setErro(`Falta${faltam === 1 ? '' : 'm'} ${faltam} foto${faltam === 1 ? '' : 's'}: uma do item inteiro e uma de perto (mancha, etiqueta ou lacre).`);
    aoConfirmar();
  };
  return (
    <Janela titulo="Confirmar coleta" aoFechar={aoFechar}>
      <div><strong>{tituloItem(dados, x.item)}</strong> · Pedido {x.pedido.numero}<div className="mudo">{x.item.descricao}</div></div>
      <div className="rotulo">Fotos na coleta ({Math.min(fotos.length, FOTOS_MINIMAS)} de {FOTOS_MINIMAS})</div>
      <div className="pequeno mudo">Obrigatório: {FOTOS_MINIMAS} fotos, uma do item inteiro e uma de perto. Vale câmera ou galeria.</div>
      <div className="linha fotos-item">{fotos.map(f => <FotoItem key={f.id} foto={f} />)}<BotaoFoto item={x.item} galeria aoAdicionar={() => setErro('')} /></div>
      {erro && <div className="erro">{erro}</div>}
      <div className="linha">
        <button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={confirmar}>Confirmar coleta</button>
      </div>
    </Janela>
  );
}

/** Botão que abre a câmera (no celular) e guarda a foto no aparelho até subir. Com galeria, também deixa escolher fotos já tiradas. */
export function BotaoFoto({ item, momento = 'antes', galeria, aoAdicionar }: { item: Item; momento?: Momento; galeria?: boolean; aoAdicionar?: () => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const arquivos = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const guardar = async (entrada: HTMLInputElement) => {
    const fs = [...(entrada.files ?? [])]; entrada.value = '';
    for (const f of fs) {
      try {
        const blob = await reduzirFoto(f), id = uid();
        await app.guardarFoto(id, blob);
        await app.executar({ tipo: 'foto', foto: { id, item_id: item.id, caminho: `${item.id}/${id}.jpg`, criado_em: new Date().toISOString(), momento } });
        aoAdicionar?.();
      } catch (x) { toast(String((x as Error).message)); }
    }
  };
  return (
    <>
      {galeria ? <>
        <button type="button" className="foto foto-botao" onClick={() => camera.current?.click()} aria-label="Tirar foto com a câmera"><Icone nome="camera" /><span>Câmera</span></button>
        <button type="button" className="foto foto-botao" onClick={() => arquivos.current?.click()} aria-label="Escolher foto da galeria"><Icone nome="galeria" /><span>Galeria</span></button>
        <input ref={arquivos} data-foto="galeria" type="file" accept="image/*" multiple hidden onChange={e => void guardar(e.target)} />
      </> : (
        <button type="button" className="foto" style={{ border: '2px dashed var(--line)', display: 'grid', placeItems: 'center', cursor: 'pointer', background: 'transparent' }} onClick={() => camera.current?.click()} aria-label="Adicionar foto">
          <Icone nome="camera" />
        </button>
      )}
      <input ref={camera} data-foto="camera" type="file" accept="image/*" capture="environment" hidden onChange={e => void guardar(e.target)} />
    </>
  );
}

/** Linha de item usada nas listas do início, painel e avisos. */
export function LinhaItem({ x, acao, mostrarLoja, mostrarEndereco, mostrarPrestador, aoAgir }: {
  x: ItemCompleto; acao?: boolean; mostrarLoja?: boolean; mostrarEndereco?: boolean; mostrarPrestador?: boolean; aoAgir?: (x: ItemCompleto) => void;
}) {
  const { dados } = useApp();
  const { ir } = useNav();
  const loja = dados.lojas.find(l => l.id === x.pedido.loja_id)?.curto;
  const semFollowup = x.info.atrasado && !dados.followups.some(f => f.item_id === x.item.id);
  return (
    <div className="cartao">
      <button className="linha entre" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => ir({ tela: 'pedido', pedidoId: x.pedido.id })}>
        <div className="quebra">
          <div style={{ fontWeight: 700 }}>{x.item.lacre && <span className="lacre"><small>#</small>{x.item.lacre} </span>}{tituloItem(dados, x.item)}</div>
          <div className="pequeno mudo">Pedido {x.pedido.numero} · {x.pedido.cliente_nome}{mostrarLoja && loja ? ` · ${loja}` : ''}{mostrarPrestador ? ` · ${x.item.prestador}` : ''}</div>
          {mostrarEndereco && <div className="pequeno">{x.pedido.cliente_end}</div>}
          {x.info.novoPrazo && <div className="pequeno" style={{ color: 'var(--accent-700)', fontWeight: 600 }}>Prazo prometido: {fmtDia(x.info.novoPrazo)}{x.info.novoPrazoVencido ? ' (vencido)' : ''}</div>}
        </div>
        <div className="linha" style={{ gap: 6 }}>
          {x.info.atrasado && <span className="tag forte">Atrasado {x.info.diasAtraso} {x.info.diasAtraso > 1 ? 'dias' : 'dia'}</span>}
          {semFollowup && <span className="tag contorno">Sem follow-up</span>}
          <span className={classeEtapa(x.item.etapa)}>{ETAPAS[x.item.etapa]}</span>
        </div>
      </button>
      {(mostrarEndereco || acao) && (
        <div className="linha">
          {mostrarEndereco && <a className="btn btn-secundario" href={linkTel(x.pedido.cliente_tel)}><Icone nome="telefone" tam={16} />{x.pedido.cliente_tel}</a>}
          {acao && x.info.pode && aoAgir && <button className="btn btn-primario" onClick={() => aoAgir(x)}>{x.info.acao}</button>}
        </div>
      )}
    </div>
  );
}

/** Exporta itens atrasados em Excel ou PDF para enviar às empresas prestadoras. */
export function BotoesExportar({ itens, rotulo }: { itens: ItemCompleto[]; rotulo?: string }) {
  const { dados } = useApp();
  const toast = useToast();
  const colunas = ['Lacre', 'Item', 'Serviço', 'Empresa', 'Enviado em', 'Dias de atraso'];
  const linhas = () => itens.map(x => [
    x.item.lacre || '—', x.item.descricao, tituloItem(dados, x.item), x.item.prestador,
    x.info.inicio ? fmtData(x.info.inicio) : '—', x.info.diasAtraso,
  ]);
  const nome = `tapetes-e-moveis-atrasados-${hojeISO()}`;
  const exportar = (tipo: 'xlsx' | 'pdf' | 'csv') => {
    if (!itens.length) return toast('Nenhum item atrasado para exportar');
    const sub = `${itens.length} item(ns)  ·  atraso contado pelo prazo combinado com a empresa`;
    if (tipo === 'csv') baixar(csv([colunas, ...linhas()]), `${nome}.csv`, 'text/csv;charset=utf-8');
    else if (tipo === 'xlsx') baixar(planilhaXlsx([colunas, ...linhas()], { aba: 'Atrasados', titulo: 'Itens atrasados · Casa Trama', subtitulo: `${sub}  ·  emitido em ${fmtData(Date.now())}`, larguras: [10, 30, 28, 26, 14, 16] }), `${nome}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else {
      const empresas = new Set(itens.map(x => x.item.prestador).filter(Boolean)).size;
      const maior = Math.max(0, ...itens.map(x => x.info.diasAtraso));
      baixar(relatorioPdf({
        titulo: 'Itens atrasados', subtitulo: sub,
        resumo: [{ rotulo: 'Itens atrasados', valor: itens.length, destaque: true }, { rotulo: 'Empresas envolvidas', valor: empresas }, { rotulo: 'Maior atraso (dias)', valor: maior }],
        colunas: [{ nome: 'Lacre', largura: 60 }, { nome: 'Item', largura: 200 }, { nome: 'Serviço', largura: 160 }, { nome: 'Empresa', largura: 160 }, { nome: 'Enviado em', largura: 80 }, { nome: 'Dias de atraso', largura: 102, alinhar: 'direita' }],
        linhas: linhas(),
      }), `${nome}.pdf`, 'application/pdf');
    }
    toast(tipo === 'xlsx' ? 'Planilha exportada' : tipo === 'csv' ? 'CSV exportado' : 'PDF exportado');
  };
  return (
    <div className="cartao destaque">
      <strong>{rotulo ?? `${itens.length} ${itens.length === 1 ? 'item atrasado' : 'itens atrasados'}`}</strong>
      <span className="pequeno mudo">Exporte a lista para enviar às empresas prestadoras.</span>
      <div className="linha">
        <button className="btn btn-secundario" onClick={() => exportar('xlsx')}><Icone nome="baixar" tam={16} />Excel (.xlsx)</button>
        <button className="btn btn-primario" onClick={() => exportar('pdf')}><Icone nome="baixar" tam={16} />PDF</button>
        <button className="btn btn-secundario" onClick={() => exportar('csv')}><Icone nome="baixar" tam={16} />CSV</button>
      </div>
    </div>
  );
}
