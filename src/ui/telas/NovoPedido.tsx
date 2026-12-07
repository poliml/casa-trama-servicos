import { useRef, useState } from 'react';
import { app, uid, useApp } from '../../data/sincronizacao';
import { etapasDoItem, faltamFotos, FOTOS_MINIMAS, ofertasPara, prazoTexto, proximoNumeroInterno } from '../../domain/regras';
import { TIPOS_TAPETE, type Evento, type Item, type Logistica, type Perfil } from '../../domain/tipos';
import { Campo, Chips, Icone, Janela, reduzirFoto, useNav, useToast } from '../comum';

interface Rascunho { item: Item; fotos: Blob[] }

function JanelaItem({ lojaId, ocupados, aoSalvar, aoFechar }: {
  lojaId: string; ocupados: string[]; aoSalvar: (r: Rascunho) => void; aoFechar: () => void;
}) {
  const { dados } = useApp();
  const toast = useToast();
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ servico: '', tipo: 'Sintético', lacre: '', descricao: '', empresa: '', outroNome: '', outroDias: '' });
  const [fotos, setFotos] = useState<Blob[]>([]);
  const [previas, setPrevias] = useState<string[]>([]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const serv = dados.servicos.find(s => s.id === f.servico);
  const tapete = serv?.categoria === 'tapete';
  const ofertas = f.servico ? ofertasPara(dados, f.servico, f.tipo, lojaId) : [];
  const escolhida = ofertas.find(o => o.empresa.id === f.empresa);
  const muda = (k: keyof typeof f, v: string) => setF(x => {
    const n = { ...x, [k]: v };
    if (k === 'servico' || k === 'tipo') { const o = ofertasPara(dados, n.servico, n.tipo, lojaId); n.empresa = o[0]?.empresa.id ?? 'outro'; }
    return n;
  });

  const adicionar = async (entrada: HTMLInputElement) => {
    const arquivos = [...(entrada.files ?? [])]; entrada.value = '';
    for (const a of arquivos) {
      try { const b = await reduzirFoto(a); setFotos(x => [...x, b]); setPrevias(x => [...x, URL.createObjectURL(b)]); setErros(x => ({ ...x, fotos: '' })); }
      catch (x) { toast(String((x as Error).message)); }
    }
  };

  const salvar = () => {
    const er: Record<string, string> = {};
    if (!serv) er.servico = 'Escolha o serviço.';
    if (tapete) {
      if (!/^\d{4}$/.test(f.lacre)) er.lacre = 'O lacre tem 4 dígitos.';
      else if (ocupados.includes(f.lacre)) er.lacre = 'Este lacre já está em uso nesta loja.';
    }
    if (f.descricao.trim().length < 5) er.descricao = 'Descreva o item e o serviço a fazer.';
    const faltam = faltamFotos(fotos.length);
    if (faltam) er.fotos = `Falta${faltam === 1 ? '' : 'm'} ${faltam} foto${faltam === 1 ? '' : 's'} deste item.`;
    let prest: Pick<Item, 'empresa_id' | 'prestador' | 'interno' | 'prazo_dias' | 'prazo_uteis'> | null = null;
    if (escolhida) prest = { empresa_id: escolhida.empresa.id, prestador: escolhida.empresa.nome, interno: escolhida.empresa.interna, prazo_dias: escolhida.oferta.dias, prazo_uteis: escolhida.oferta.dias_uteis };
    else if (serv) {
      const d = parseInt(f.outroDias, 10);
      if (!f.outroNome.trim() || !(d > 0)) er.prestador = 'Informe o prestador e o prazo em dias.';
      else prest = { empresa_id: null, prestador: f.outroNome.trim(), interno: false, prazo_dias: d, prazo_uteis: false };
    }
    if (Object.keys(er).length || !prest || !serv) {
      setErros(er);
      // no celular o erro pode estar fora da tela: leva até o primeiro
      requestAnimationFrame(() => document.querySelector('.janela .erro')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    const agora = new Date().toISOString();
    aoSalvar({ fotos, item: { id: uid(), pedido_id: '', servico_id: serv.id, tipo: tapete ? f.tipo : '', lacre: tapete ? f.lacre : '', descricao: f.descricao.trim(), ...prest, etapa: 'enviado', etapa_em: agora, criado_em: agora } });
  };

  return (
    <Janela titulo="Novo item" aoFechar={aoFechar}>
      <Campo rotulo="Serviço" erro={erros.servico}><Chips rotulo="Serviço" opcoes={dados.servicos.map(s => ({ v: s.id, t: s.nome }))} valor={f.servico} aoMudar={v => muda('servico', v)} /></Campo>
      {tapete && <>
        <Campo rotulo="Tipo de tapete"><Chips rotulo="Tipo de tapete" opcoes={TIPOS_TAPETE.map(t => ({ v: t, t }))} valor={f.tipo} aoMudar={v => muda('tipo', v)} /></Campo>
        <Campo rotulo="Número do lacre" erro={erros.lacre}><input className="entrada lacre-entrada" inputMode="numeric" placeholder="0000" maxLength={4} value={f.lacre} onChange={e => muda('lacre', e.target.value.replace(/\D/g, '').slice(0, 4))} /></Campo>
      </>}
      <Campo rotulo="Descrição do item e do serviço" erro={erros.descricao}><textarea className="entrada" placeholder="Ex.: tapete sala 2,00 × 3,00 bege, mancha no canto" value={f.descricao} onChange={e => muda('descricao', e.target.value)} /></Campo>
      <Campo rotulo={`Fotos (${Math.min(fotos.length, FOTOS_MINIMAS)} de ${FOTOS_MINIMAS}${fotos.length > FOTOS_MINIMAS ? ` + ${fotos.length - FOTOS_MINIMAS}` : ''})`} erro={erros.fotos} ajuda={`Obrigatório: ${FOTOS_MINIMAS} fotos, uma do item inteiro e uma de perto (mancha, etiqueta ou lacre). Vale câmera ou galeria, como a foto que o cliente mandou no WhatsApp.`}>
        <div className="linha fotos-item">
          {previas.map((u, k) => (
            <div key={u} className="foto-previa">
              <img className="foto" src={u} alt={`Foto ${k + 1} do item`} />
              <button type="button" className="foto-tirar" aria-label={`Remover foto ${k + 1}`} onClick={() => { setFotos(x => x.filter((_, i) => i !== k)); setPrevias(x => x.filter((_, i) => i !== k)); URL.revokeObjectURL(u); }}><Icone nome="fechar" tam={14} /></button>
            </div>
          ))}
          <button type="button" className={`foto foto-botao${erros.fotos ? ' com-erro' : ''}`} onClick={() => camera.current?.click()} aria-label="Tirar foto com a câmera"><Icone nome="camera" /><span>Câmera</span></button>
          <button type="button" className={`foto foto-botao${erros.fotos ? ' com-erro' : ''}`} onClick={() => galeria.current?.click()} aria-label="Escolher foto da galeria"><Icone nome="galeria" /><span>Galeria</span></button>
          <input ref={camera} data-foto="camera" type="file" accept="image/*" capture="environment" hidden onChange={e => void adicionar(e.target)} />
          <input ref={galeria} data-foto="galeria" type="file" accept="image/*" multiple hidden onChange={e => void adicionar(e.target)} />
        </div>
      </Campo>
      {serv && (
        <Campo rotulo="Onde é feito" erro={erros.prestador} ajuda={escolhida ? `Prazo de ${escolhida.empresa.nome}: ${prazoTexto(escolhida.oferta.dias, escolhida.oferta.dias_uteis)}. Passou disso, o item aparece como atrasado.` : undefined}>
          <Chips rotulo="Onde é feito" opcoes={[...ofertas.map(o => ({ v: o.empresa.id, t: `${o.empresa.nome} · ${prazoTexto(o.oferta.dias, o.oferta.dias_uteis)}` })), { v: 'outro', t: 'Outro prestador' }]} valor={f.empresa} aoMudar={v => muda('empresa', v)} />
          {f.empresa === 'outro' && <div className="duas">
            <input className="entrada" placeholder="Nome do prestador" value={f.outroNome} onChange={e => muda('outroNome', e.target.value)} />
            <input className="entrada" inputMode="numeric" placeholder="Prazo em dias" value={f.outroDias} onChange={e => muda('outroDias', e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </div>}
        </Campo>
      )}
      <div className="linha"><button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Adicionar item</button></div>
    </Janela>
  );
}

export function NovoPedido({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const { ir } = useNav();
  const toast = useToast();
  const admin = eu.papel === 'admin';
  const [f, setF] = useState({ numero: '', loja: eu.loja_id ?? dados.lojas[0]?.id ?? '', vendedor: eu.papel === 'vend' ? eu.id : '', nome: '', tel: '', end: '', logistica: 'loja' as Logistica });
  const [itens, setItens] = useState<Rascunho[]>([]);
  const [abrirItem, setAbrirItem] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const muda = (k: keyof typeof f, v: string) => { setF(x => ({ ...x, [k]: v })); setErros(e => ({ ...e, [k]: '' })); };
  const vendedores = dados.perfis.filter(u => u.papel === 'vend' && u.status === 'ativo' && u.loja_id === f.loja);
  const pedidosLoja = dados.pedidos.filter(p => p.loja_id === f.loja);
  const ocupados = [
    ...itens.map(r => r.item.lacre),
    ...dados.itens.filter(i => pedidosLoja.some(p => p.id === i.pedido_id) && i.lacre && !['entregue', 'cancelado'].includes(i.etapa)).map(i => i.lacre),
  ].filter(Boolean);

  const salvar = async () => {
    const er: Record<string, string> = {};
    const ref = f.numero.trim();
    if (ref && pedidosLoja.some(p => p.numero.toLowerCase() === ref.toLowerCase())) er.numero = 'Já existe um pedido com essa referência nesta loja.';
    if (!f.vendedor) er.vendedor = 'Escolha o vendedor.';
    if (!f.nome.trim()) er.nome = 'Informe o nome do cliente.';
    if (f.tel.replace(/\D/g, '').length < 10) er.tel = 'Telefone com DDD.';
    if (f.logistica === 'motorista' && !f.end.trim()) er.end = 'O motorista precisa do endereço.';
    if (!itens.length) er.itens = 'Adicione pelo menos um item.';
    else if (itens.some(r => faltamFotos(r.fotos.length))) er.itens = `Todo item precisa de ${FOTOS_MINIMAS} fotos.`;
    if (Object.keys(er).length) return setErros(er);
    const agora = new Date().toISOString(), id = uid();
    // Sem referência (ex.: coleta pedida pelo WhatsApp), o app cria um: primeiro nome do cliente + sequência (ana-00001).
    const numero = ref || proximoNumeroInterno(f.nome, pedidosLoja.map(p => p.numero));
    const pedido = { id, numero, loja_id: f.loja, vendedor_id: f.vendedor, cliente_nome: f.nome.trim(), cliente_tel: f.tel.trim(), cliente_end: f.end.trim(), logistica: f.logistica, criado_em: agora };
    const its: Item[] = itens.map(r => ({ ...r.item, pedido_id: id, etapa: etapasDoItem(r.item, pedido)[0] }));
    const evs: Evento[] = its.map(i => ({ id: uid(), item_id: i.id, etapa: i.etapa, em: agora, por_nome: eu.nome, por_id: eu.id }));
    await app.executar({ tipo: 'pedido', pedido, itens: its, eventos: evs });
    for (const [k, r] of itens.entries()) {
      for (const b of r.fotos) {
        const fid = uid();
        await app.guardarFoto(fid, b);
        await app.executar({ tipo: 'foto', foto: { id: fid, item_id: its[k].id, caminho: `${its[k].id}/${fid}.jpg`, criado_em: agora, momento: 'antes' } });
      }
    }
    toast(`Pedido ${pedido.numero} salvo`);
    ir({ tela: 'pedido', pedidoId: id });
  };

  return (
    <>
      <button className="btn btn-fantasma" onClick={() => ir({ tela: 'principal' })}><Icone nome="voltar" />Voltar</button>
      <div className="topo"><h1>Novo pedido</h1></div>
      <div className="formulario" style={{ maxWidth: 640 }}>
        <Campo rotulo="Nº de referência (opcional)" ajuda="Número do sistema de vendas, se houver. Em branco, o app cria um com o nome do cliente (ex.: ana-00001)." erro={erros.numero}><input className="entrada lacre-entrada ref-entrada" maxLength={20} value={f.numero} onChange={e => muda('numero', e.target.value.slice(0, 20))} /></Campo>
        {admin && <Campo rotulo="Loja"><Chips rotulo="Loja" opcoes={dados.lojas.map(l => ({ v: l.id, t: l.curto }))} valor={f.loja} aoMudar={v => { setF(x => ({ ...x, loja: v, vendedor: '' })); }} /></Campo>}
        {eu.papel !== 'vend' && <Campo rotulo="Vendedor responsável" erro={erros.vendedor}>
          {vendedores.length ? <Chips rotulo="Vendedor" opcoes={vendedores.map(u => ({ v: u.id, t: u.nome }))} valor={f.vendedor} aoMudar={v => muda('vendedor', v)} /> : <span className="mudo pequeno">Nenhum vendedor ativo nesta loja.</span>}
        </Campo>}
        <Campo rotulo="Cliente" erro={erros.nome}><input className="entrada" autoComplete="off" placeholder="Nome do cliente" value={f.nome} onChange={e => muda('nome', e.target.value)} /></Campo>
        <div className="duas">
          <Campo rotulo="Telefone" erro={erros.tel}><input className="entrada" type="tel" placeholder="(00) 90000-0000" value={f.tel} onChange={e => muda('tel', e.target.value)} /></Campo>
          <Campo rotulo={f.logistica === 'motorista' ? 'Endereço' : 'Endereço (opcional)'} erro={erros.end}><input className="entrada" value={f.end} onChange={e => muda('end', e.target.value)} /></Campo>
        </div>
        <Campo rotulo="Retirada e entrega"><Chips<Logistica> rotulo="Retirada e entrega" opcoes={[{ v: 'loja', t: 'Cliente leva e busca na loja' }, { v: 'motorista', t: 'Motorista retira e entrega' }]} valor={f.logistica} aoMudar={v => muda('logistica', v)} /></Campo>
        <Campo rotulo={`Itens (${itens.length})`} erro={erros.itens}>
          <div className="lista">
            {itens.map(r => (
              <div key={r.item.id} className="cartao linha entre">
                <div className="quebra"><strong>{dados.servicos.find(s => s.id === r.item.servico_id)?.nome}{r.item.lacre ? ` · #${r.item.lacre}` : ''}</strong><div className="pequeno mudo">{r.item.prestador} · {prazoTexto(r.item.prazo_dias, r.item.prazo_uteis)} · {r.fotos.length} foto{r.fotos.length === 1 ? '' : 's'}</div></div>
                <button className="btn btn-fantasma" onClick={() => setItens(x => x.filter(y => y.item.id !== r.item.id))}>Remover</button>
              </div>
            ))}
            <button className="btn btn-secundario" onClick={() => setAbrirItem(true)}><Icone nome="mais" tam={18} />Adicionar item</button>
          </div>
        </Campo>
        <button className="btn btn-primario btn-bloco" onClick={() => void salvar()}>Salvar pedido</button>
      </div>
      {abrirItem && <JanelaItem lojaId={f.loja} ocupados={ocupados} aoFechar={() => setAbrirItem(false)} aoSalvar={r => { setItens(x => [...x, r]); setAbrirItem(false); setErros(e => ({ ...e, itens: '' })); }} />}
    </>
  );
}
