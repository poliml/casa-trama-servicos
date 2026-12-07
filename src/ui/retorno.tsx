// Volta do item da empresa: fotos "depois", registro de problema e o PDF da
// ocorrência com as fotos de antes e depois para enviar à empresa.
import { useState } from 'react';
import { app, uid, useApp } from '../data/sincronizacao';
import { pdfOcorrencia, type FotoPdf } from '../domain/pdfOcorrencia';
import { fmtData, fmtDataHora, hojeISO, tituloItem } from '../domain/regras';
import { PROBLEMAS, type Dados, type Foto, type Ocorrencia } from '../domain/tipos';
import { FotoItem, Icone, Janela, useToast } from './comum';
import { BotaoFoto, type ItemCompleto } from './itens';

export const momentoDa = (f: Foto) => f.momento ?? 'antes';
export const fotosDo = (dados: Dados, itemId: string, momento: 'antes' | 'depois') =>
  dados.fotos.filter(f => f.item_id === itemId && momentoDa(f) === momento).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
export const ocorrenciasDo = (dados: Dados, itemId: string) =>
  (dados.ocorrencias ?? []).filter(o => o.item_id === itemId).sort((a, b) => a.criado_em.localeCompare(b.criado_em));

/** Etiqueta do item que voltou com problema. */
export const TagProblema = () => <span className="tag" style={{ background: 'var(--accent-700)', color: '#fff' }}>Problema na lavagem</span>;

/** Campos do problema: tipos (vários) e observação. */
function CamposProblema({ problemas, setProblemas, obs, setObs }: { problemas: string[]; setProblemas: (p: string[]) => void; obs: string; setObs: (o: string) => void }) {
  return (
    <>
      <div className="rotulo">O que aconteceu?</div>
      <div className="chips" role="group" aria-label="Problemas">
        {PROBLEMAS.map(p => {
          const ativo = problemas.includes(p);
          return <button key={p} type="button" className={`chip${ativo ? ' ativo' : ''}`} aria-pressed={ativo} onClick={() => setProblemas(ativo ? problemas.filter(x => x !== p) : [...problemas, p])}>{p}</button>;
        })}
      </div>
      <textarea className="entrada" aria-label="Observação do problema" placeholder="Descreva o problema: onde está, tamanho, como estava antes" value={obs} onChange={e => setObs(e.target.value)} />
    </>
  );
}

function useRegistrarProblema() {
  const { perfil } = useApp();
  return async (itemId: string, problemas: string[], obs: string) => {
    if (!perfil) return;
    await app.executar({ tipo: 'ocorrencia', ocorrencia: { id: uid(), item_id: itemId, problemas, obs: obs.trim(), por_nome: perfil.nome, por_id: perfil.id, criado_em: new Date().toISOString() } });
  };
}

/** Janela de "Marcar recebido na loja": foto obrigatória e, se for o caso, o problema. */
export function JanelaRecebido({ x, aoFechar, aoConfirmar }: { x: ItemCompleto; aoFechar: () => void; aoConfirmar: () => void }) {
  const { dados } = useApp();
  const toast = useToast();
  const registrarProblema = useRegistrarProblema();
  const [situacao, setSituacao] = useState<'ok' | 'problema' | ''>('');
  const [problemas, setProblemas] = useState<string[]>([]);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const antes = fotosDo(dados, x.item.id, 'antes'), depois = fotosDo(dados, x.item.id, 'depois');
  const confirmar = async () => {
    if (!depois.length) return setErro('Tire pelo menos uma foto do item na volta.');
    if (!situacao) return setErro('Diga se o item voltou OK ou com problema.');
    if (situacao === 'problema' && !problemas.length) return setErro('Marque o que aconteceu.');
    if (situacao === 'problema') { await registrarProblema(x.item.id, problemas, obs); toast('Problema registrado · gere o PDF na tela do pedido'); }
    aoConfirmar();
  };
  return (
    <Janela titulo="Receber da lavagem" aoFechar={aoFechar}>
      <div><strong>{tituloItem(dados, x.item)}</strong>{x.item.lacre ? ` · #${x.item.lacre}` : ''} · Pedido {x.pedido.numero}<div className="mudo pequeno">{x.item.prestador}</div></div>
      {antes.length > 0 && <>
        <div className="rotulo">Antes da lavagem</div>
        <div className="linha">{antes.map(f => <FotoItem key={f.id} foto={f} pequena />)}</div>
      </>}
      <div className="rotulo">Fotos na volta (obrigatório)</div>
      <div className="linha">{depois.map(f => <FotoItem key={f.id} foto={f} />)}<BotaoFoto item={x.item} momento="depois" aoAdicionar={() => setErro('')} /></div>
      <div className="rotulo">Como o item voltou?</div>
      <div className="chips" role="group" aria-label="Situação na volta">
        <button type="button" className={`chip${situacao === 'ok' ? ' ativo' : ''}`} aria-pressed={situacao === 'ok'} onClick={() => { setSituacao('ok'); setErro(''); }}>Recebido OK</button>
        <button type="button" className={`chip${situacao === 'problema' ? ' ativo' : ''}`} aria-pressed={situacao === 'problema'} onClick={() => { setSituacao('problema'); setErro(''); }}>Recebido com problema</button>
      </div>
      {situacao === 'problema' && <CamposProblema problemas={problemas} setProblemas={p => { setProblemas(p); setErro(''); }} obs={obs} setObs={setObs} />}
      {erro && <div className="erro">{erro}</div>}
      <div className="linha">
        <button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={() => void confirmar()}>Confirmar recebimento</button>
      </div>
    </Janela>
  );
}

/** Problema notado depois de receber: fotos "depois" e o que aconteceu. */
export function JanelaProblema({ x, aoFechar }: { x: ItemCompleto; aoFechar: () => void }) {
  const { dados } = useApp();
  const toast = useToast();
  const registrarProblema = useRegistrarProblema();
  const [problemas, setProblemas] = useState<string[]>([]);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const depois = fotosDo(dados, x.item.id, 'depois');
  const salvar = async () => {
    if (!depois.length) return setErro('Tire pelo menos uma foto mostrando o problema.');
    if (!problemas.length) return setErro('Marque o que aconteceu.');
    await registrarProblema(x.item.id, problemas, obs);
    toast('Problema registrado');
    aoFechar();
  };
  return (
    <Janela titulo="Registrar problema na lavagem" aoFechar={aoFechar}>
      <div><strong>{tituloItem(dados, x.item)}</strong>{x.item.lacre ? ` · #${x.item.lacre}` : ''} · {x.item.prestador}</div>
      <div className="rotulo">Fotos depois da lavagem</div>
      <div className="linha">{depois.map(f => <FotoItem key={f.id} foto={f} />)}<BotaoFoto item={x.item} momento="depois" aoAdicionar={() => setErro('')} /></div>
      <CamposProblema problemas={problemas} setProblemas={p => { setProblemas(p); setErro(''); }} obs={obs} setObs={setObs} />
      {erro && <div className="erro">{erro}</div>}
      <div className="linha">
        <button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={() => void salvar()}>Registrar problema</button>
      </div>
    </Janela>
  );
}

/** Monta o PDF da ocorrência e abre o compartilhar do celular (ou baixa o arquivo). */
export async function gerarPdfOcorrencia(dados: Dados, x: ItemCompleto, oc: Ocorrencia): Promise<'compartilhado' | 'baixado' | 'cancelado'> {
  const ler = async (fs: Foto[], rotulo: string): Promise<FotoPdf[]> => {
    const out: FotoPdf[] = [];
    for (const f of fs) {
      const b = await app.foto(f.id, f.caminho);
      if (b) out.push({ jpeg: new Uint8Array(await b.arrayBuffer()), legenda: `${rotulo} · ${fmtDataHora(f.criado_em)}` });
    }
    return out;
  };
  const evs = dados.eventos.filter(e => e.item_id === x.item.id);
  const quando = (etapa: string) => { const e = evs.filter(v => v.etapa === etapa).sort((a, b) => a.em.localeCompare(b.em))[0]; return e ? `${fmtData(e.em)} · ${e.por_nome}` : '-'; };
  const loja = dados.lojas.find(l => l.id === x.pedido.loja_id)?.nome ?? '';
  const empresa = dados.empresas.find(e => e.id === x.item.empresa_id);
  const bytes = pdfOcorrencia({
    titulo: 'Ocorrência na lavagem',
    subtitulo: `${x.item.prestador}${empresa?.telefone ? ` · ${empresa.telefone}` : ''}`,
    campos: [
      ['Item', `${tituloItem(dados, x.item)}${x.item.tipo ? ` · ${x.item.tipo}` : ''}`], ['Lacre', x.item.lacre ? `#${x.item.lacre}` : '-'],
      ['Descrição', x.item.descricao], ['Pedido', `${x.pedido.numero} · ${loja}`],
      ['Enviado à empresa', quando('enviado')], ['Recebido na loja', quando('recebido')],
    ],
    problemas: oc.problemas,
    obs: oc.obs,
    registro: `Registrado por ${oc.por_nome} em ${fmtDataHora(oc.criado_em)}`,
    antes: await ler(fotosDo(dados, x.item.id, 'antes'), 'Antes'),
    depois: await ler(fotosDo(dados, x.item.id, 'depois'), 'Depois'),
    rodape: `Casa Trama · emitido em ${fmtData(Date.now())}`,
  });
  const nome = `ocorrencia-${x.item.lacre || x.pedido.numero}-${hojeISO()}.pdf`;
  const arquivo = new File([bytes as BlobPart], nome, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [arquivo] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await nav.share({ files: [arquivo], title: 'Ocorrência na lavagem', text: `Ocorrência no item ${x.item.lacre ? `#${x.item.lacre}` : tituloItem(dados, x.item)} (pedido ${x.pedido.numero}): ${oc.problemas.join(', ')}.` });
      return 'compartilhado';
    } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelado'; }
  }
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'baixado';
}

/** Cartão da ocorrência na tela do pedido, com o botão do PDF. */
export function CartaoOcorrencia({ x, oc }: { x: ItemCompleto; oc: Ocorrencia }) {
  const { dados } = useApp();
  const toast = useToast();
  const [gerando, setGerando] = useState(false);
  const gerar = async () => {
    setGerando(true);
    try {
      const r = await gerarPdfOcorrencia(dados, x, oc);
      if (r !== 'cancelado') toast(r === 'compartilhado' ? 'PDF compartilhado' : 'PDF baixado');
    } catch (e) { toast(`Não foi possível gerar o PDF: ${(e as Error).message}`); }
    setGerando(false);
  };
  return (
    <div className="cartao" style={{ background: 'var(--accent-100)', gap: 6 }}>
      <div className="linha entre"><strong>{oc.problemas.join(' · ')}</strong><span className="pequeno mudo">{fmtDataHora(oc.criado_em)} · {oc.por_nome}</span></div>
      {oc.obs && <div className="quebra">{oc.obs}</div>}
      <div className="linha">
        <button className="btn btn-primario" disabled={gerando} onClick={() => void gerar()}><Icone nome="baixar" tam={16} />{gerando ? 'Gerando PDF…' : 'PDF para a empresa'}</button>
      </div>
    </div>
  );
}
