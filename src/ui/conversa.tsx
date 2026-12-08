// Conversa de uma visita da agenda: quem marcou, o motorista do carro e a loja.
// Funciona sem internet: a mensagem (e a foto) entra na fila e sobe depois.
import { useEffect, useRef, useState } from 'react';
import { app, uid, useApp } from '../data/sincronizacao';
import { mensagensDa, naoLidas, respostasProntas } from '../domain/chat';
import { hojeISO } from '../domain/regras';
import { TIPOS_VISITA, type Perfil, type Visita } from '../domain/tipos';
import { FotoItem, Icone, Janela, reduzirFoto, useToast } from './comum';

const hora = (iso: string) => {
  const d = new Date(iso);
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return hojeISO(d.getTime()) === hojeISO() ? hm : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hm}`;
};

/** Botão da parada: abre a conversa e mostra quantas mensagens novas há. */
export function BotaoConversa({ eu, visita, aoAbrir }: { eu: Perfil; visita: Visita; aoAbrir: () => void }) {
  const { dados } = useApp();
  const total = mensagensDa(dados, visita.id).length;
  const novas = naoLidas(dados, eu, visita.id);
  return (
    <button type="button" className={`btn ${novas ? 'btn-secundario' : 'btn-fantasma'} botao-conversa`} onClick={aoAbrir}
      aria-label={`Conversa com ${visita.cliente_nome}${novas ? `: ${novas} mensagens novas` : ''}`}>
      <Icone nome="conversa" tam={16} />Conversa{total > 0 && !novas && <span className="mudo"> ({total})</span>}
      {novas > 0 && <span className="selo-inline">{novas}</span>}
    </button>
  );
}

export function Conversa({ eu, visita, aoFechar }: { eu: Perfil; visita: Visita; aoFechar: () => void }) {
  const { dados, fila } = useApp();
  const toast = useToast();
  const [texto, setTexto] = useState('');
  const lista = useRef<HTMLDivElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const msgs = mensagensDa(dados, visita.id);
  const pendentes = new Set(fila.flatMap(f => (f.op.tipo === 'mensagem' ? [f.op.mensagem.id] : [])));
  const carro = dados.carros.find(c => c.id === visita.carro_id);
  const motorista = dados.perfis.find(p => p.id === carro?.motorista_id)?.nome;
  const loja = dados.lojas.find(l => l.id === visita.loja_id)?.curto;
  const com = [visita.criado_por_nome || 'quem marcou', motorista ? `${motorista} (motorista)` : 'motoristas', loja ? `equipe ${loja}` : ''].filter(Boolean).join(', ');
  const ultima = msgs.at(-1)?.criado_em ?? '';
  const novas = naoLidas(dados, eu, visita.id);

  // abriu ou chegou mensagem nova: rola para o fim e marca como lida
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
    if (novas > 0) {
      const agora = new Date().toISOString();
      void app.executar({ tipo: 'conversa_lida', visita_id: visita.id, em: ultima > agora ? ultima : agora });
    }
  }, [msgs.length, novas, ultima, visita.id]);

  const enviar = async (t: string, rapida: boolean, foto?: Blob) => {
    const id = uid();
    const caminho = foto ? `chat/${visita.id}/${id}.jpg` : null;
    if (foto) await app.guardarFoto(id, foto);
    await app.executar({
      tipo: 'mensagem',
      mensagem: { id, visita_id: visita.id, autor_id: eu.id, autor_nome: eu.nome, texto: t.trim(), foto_caminho: caminho, rapida, criado_em: new Date().toISOString() },
    });
  };
  const enviarTexto = () => { if (!texto.trim()) return; void enviar(texto, false); setTexto(''); };
  const enviarFoto = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try { await enviar(texto, false, await reduzirFoto(f)); setTexto(''); } catch (e) { toast((e as Error).message); }
  };

  return (
    <Janela titulo={`Conversa · ${visita.cliente_nome}`} aoFechar={aoFechar}>
      <span className="pequeno mudo" style={{ marginTop: -10 }}>{TIPOS_VISITA[visita.tipo]} · {visita.endereco}<br />Nesta conversa: {com}.</span>
      <div className="conversa" ref={lista} aria-live="polite">
        {msgs.length === 0 && <span className="pequeno mudo conversa-vazia">Nenhuma mensagem ainda. Use uma resposta pronta ou escreva abaixo.</span>}
        {msgs.map(m => {
          const minha = m.autor_id === eu.id;
          return (
            <div key={m.id} className={`balao${minha ? ' meu' : ''}${m.rapida ? ' rapida' : ''}`}>
              {!minha && <span className="balao-autor">{m.autor_nome || 'Alguém'}</span>}
              {m.foto_caminho && <FotoItem foto={{ id: m.id, caminho: m.foto_caminho }} alt="Foto enviada na conversa" />}
              {m.texto && <span className="quebra">{m.texto}</span>}
              <span className="balao-hora">{pendentes.has(m.id) ? 'enviando…' : hora(m.criado_em)}</span>
            </div>
          );
        })}
      </div>
      <div className="chips respostas" role="group" aria-label="Respostas prontas">
        {respostasProntas(eu.papel).map(r => <button key={r} type="button" className="chip" onClick={() => void enviar(r, true)}>{r}</button>)}
      </div>
      <form className="linha conversa-envio" onSubmit={e => { e.preventDefault(); enviarTexto(); }}>
        <button type="button" className="btn btn-fantasma icone-so" onClick={() => camera.current?.click()} aria-label="Tirar foto"><Icone nome="camera" tam={18} /></button>
        <button type="button" className="btn btn-fantasma icone-so" onClick={() => galeria.current?.click()} aria-label="Foto da galeria"><Icone nome="galeria" tam={18} /></button>
        <input className="entrada" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escreva uma mensagem" aria-label="Mensagem" maxLength={2000} />
        <button type="submit" className="btn btn-primario icone-so" disabled={!texto.trim()} aria-label="Enviar"><Icone nome="enviar" tam={18} /></button>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e => void enviarFoto(e.target)} />
        <input ref={galeria} type="file" accept="image/*" hidden onChange={e => void enviarFoto(e.target)} />
      </form>
    </Janela>
  );
}
