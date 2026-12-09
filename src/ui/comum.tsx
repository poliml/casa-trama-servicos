import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { app, useApp } from '../data/sincronizacao';
import { linkWhats, mensagemCliente, relativo } from '../domain/regras';
import type { Foto } from '../domain/tipos';

// ---------- navegação ----------
export type Aba = 'inicio' | 'pedidos' | 'agenda' | 'avisos' | 'painel' | 'empresas' | 'perfil';
export interface Nav { aba: Aba; tela: 'principal' | 'pedido' | 'novo'; pedidoId?: string; loja?: string }
export const NavCtx = createContext<{ nav: Nav; ir: (n: Partial<Nav>) => void }>({ nav: { aba: 'inicio', tela: 'principal' }, ir: () => {} });
export const useNav = () => useContext(NavCtx);

// ---------- mensagens rápidas ----------
export const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 2800); return () => clearTimeout(t); }, [msg]);
  return <ToastCtx.Provider value={setMsg}>{children}{msg && <div className="aviso-toast" role="status">{msg}</div>}</ToastCtx.Provider>;
}

// ---------- ícones ----------
const caminhos: Record<string, ReactNode> = {
  inicio: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></>,
  pedidos: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
  avisos: <><path d="M10.27 21a2 2 0 0 0 3.46 0" /><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" /></>,
  painel: <><path d="M3 3v18h18" /><path d="M18 17V9M13 17V5M8 17v-3" /></>,
  empresas: <><path d="M3 21h18M5 21V7l7-4 7 4v14" /><path d="M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01" /></>,
  perfil: <><circle cx="12" cy="7" r="4" /><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /></>,
  agenda: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></>,
  mapa: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  mais: <path d="M12 5v14M5 12h14" />,
  voltar: <path d="m15 18-6-6 6-6" />,
  telefone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />,
  camera: <><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3" /></>,
  baixar: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
  recolher: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M9 3v18" /><path d="m16 15-3-3 3-3" /></>,
  expandir: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M9 3v18" /><path d="m14 9 3 3-3 3" /></>,
  topo: <path d="m18 15-6-6-6 6" />,
  galeria: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" /></>,
  fechar: <path d="M18 6 6 18M6 6l12 12" />,
  conversa: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12Z" />,
  whatsapp: <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12Z" /><path d="M9.2 8.6c0 3.4 2.8 6.2 6.2 6.2l.8-1.6-1.9-.9-.9.8a4.6 4.6 0 0 1-2.4-2.4l.8-.9-.9-1.9Z" strokeWidth={1.4} /></>,
  enviar: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4Z" /></>,
  busca: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
};
export const Icone = ({ nome, tam = 20 }: { nome: keyof typeof caminhos | string; tam?: number }) => (
  <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{caminhos[nome]}</svg>
);

/** Abre a conversa com o cliente no WhatsApp, já com uma mensagem pronta (quem fala, loja e pedido) que dá para mudar antes de enviar. */
export function BotaoWhats({ tel, cliente, lojaId, pedido, assunto, numero, classe = 'btn-whats' }: { tel: string; cliente: string; lojaId?: string | null; pedido?: string | number; assunto?: string; numero?: boolean; classe?: string }) {
  const { perfil, dados } = useApp();
  const loja = dados.lojas.find(l => l.id === lojaId)?.nome;
  const texto = mensagemCliente({ cliente, eu: perfil?.nome, loja, pedido, assunto });
  return (
    <a className={`btn ${classe}`} href={linkWhats(tel, texto)} target="_blank" rel="noreferrer" aria-label={`Conversar com ${cliente} no WhatsApp`}>
      <Icone nome="whatsapp" tam={18} />{numero ? tel : 'WhatsApp'}
    </a>
  );
}

export const Marca = () => (
  <div className="marca"><img className="marca-icone" src="/icon.svg" alt="" /><span className="marca-nome">Casa Trama</span></div>
);

// ---------- peças de formulário ----------
export function Chips<T extends string>({ opcoes, valor, aoMudar, rotulo }: { opcoes: { v: T; t: string }[]; valor: T | T[]; aoMudar: (v: T) => void; rotulo?: string }) {
  const ativo = (v: T) => (Array.isArray(valor) ? valor.includes(v) : valor === v);
  return (
    <div className="chips" role="group" aria-label={rotulo}>
      {opcoes.map(o => <button key={o.v} type="button" className={`chip${ativo(o.v) ? ' ativo' : ''}`} aria-pressed={ativo(o.v)} onClick={() => aoMudar(o.v)}>{o.t}</button>)}
    </div>
  );
}

export const Campo = ({ rotulo, erro, ajuda, children }: { rotulo: string; erro?: string; ajuda?: string; children: ReactNode }) => (
  <div className="campo">
    <label>{rotulo}</label>
    {children}
    {ajuda && <div className="ajuda">{ajuda}</div>}
    {erro && <div className="erro">{erro}</div>}
  </div>
);

export function Janela({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aoFechar]);
  return (
    <div className="fundo" onClick={aoFechar}>
      <div className="janela" role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

export const Stat = ({ n, rotulo, tipo, ativo, aoClicar }: { n: number | string; rotulo: string; tipo: 'laranja' | 'verde' | 'neutro' | 'alerta'; ativo?: boolean; aoClicar?: () => void }) => {
  const cor = { laranja: ['var(--accent-100)', 'var(--accent)'], verde: ['var(--ok-100)', 'var(--ok)'], neutro: ['var(--neutral-100)', '#8a7f73'], alerta: ['var(--accent-100)', 'var(--accent-700)'] }[tipo];
  const miolo = <><span className="bola" style={{ background: cor[1] }}>{n}</span><span>{rotulo}</span></>;
  if (!aoClicar) return <div className="stat" style={{ background: cor[0] }}>{miolo}</div>;
  return (
    <button type="button" className={`stat${ativo ? ' ativo' : ''}`} style={{ background: cor[0], ['--cor-stat' as string]: cor[1] }} aria-pressed={!!ativo} title={ativo ? 'Mostrar tudo' : `Mostrar só: ${rotulo}`} onClick={aoClicar}>
      {miolo}
    </button>
  );
};

// ---------- fotos ----------
export function FotoItem({ foto, pequena, alt = 'Foto do item' }: { foto?: Pick<Foto, 'id' | 'caminho'>; pequena?: boolean; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!foto) return;
    let vivo = true, u: string | null = null;
    void app.foto(foto.id, foto.caminho).then(b => { if (b && vivo) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { vivo = false; if (u) URL.revokeObjectURL(u); };
  }, [foto?.id, foto?.caminho]); // eslint-disable-line react-hooks/exhaustive-deps
  return url ? <img className={`foto${pequena ? ' p' : ''}`} src={url} alt={alt} /> : <div className={`foto${pequena ? ' p' : ''}`} aria-label="Foto ainda não disponível" />;
}

/** Reduz a foto para no máximo 900px e JPEG, para caber no aparelho e subir rápido. */
export function reduzirFoto(arquivo: File): Promise<Blob> {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo), img = new Image();
    img.onload = () => {
      const r = Math.min(1, 900 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? ok(b) : falha(new Error('Não foi possível ler a foto'))), 'image/jpeg', 0.75);
    };
    img.onerror = () => falha(new Error('Arquivo de imagem inválido'));
    img.src = url;
  });
}

// ---------- estado da sincronização ----------
export function PilulaSinc() {
  const s = useApp();
  const pend = s.fila.length;
  if (!s.online) return <span className="pilula off">Offline{pend ? ` · ${pend} pendente${pend > 1 ? 's' : ''}` : ''}</span>;
  if (s.sincronizando || pend) return <span className="pilula sinc">Sincronizando{pend ? ` · ${pend}` : '…'}</span>;
  return <span className="pilula ok" title={s.ultimaSinc ? `Última sincronização há ${relativo(s.ultimaSinc)}` : ''}>Sincronizado</span>;
}

export const Vazio = ({ children }: { children: ReactNode }) => <div className="cartao mudo">{children}</div>;

// ---------- listas longas: mostram 20 por vez ----------
export const POR_VEZ = 20;
/**
 * Mostra a lista aos poucos. Com `auto`, carrega os próximos sozinho quando a pessoa chega perto do fim
 * (rolagem contínua); sem `auto` (listas com outras seções abaixo), só pelo botão "Ver mais".
 * Muda `chave` (ex.: filtros) para voltar aos primeiros 20.
 */
export function Rolagem<T>({ itens, chave = '', auto = true, nome = ['item', 'itens'], children }: { itens: T[]; chave?: string; auto?: boolean; nome?: [string, string]; children: (visiveis: T[]) => ReactNode }) {
  const [qtd, setQtd] = useState(POR_VEZ);
  const [chaveAnterior, setChaveAnterior] = useState(chave);
  if (chave !== chaveAnterior) { setChaveAnterior(chave); setQtd(POR_VEZ); }
  const fim = useRef<HTMLDivElement>(null);
  const total = itens.length, mostrando = Math.min(qtd, total), falta = total - mostrando;
  useEffect(() => {
    const el = fim.current;
    if (!auto || !el || !falta || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setQtd(q => q + POR_VEZ); }, { rootMargin: '0px 0px 600px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [auto, falta, mostrando]);
  return (
    <>
      {children(itens.slice(0, mostrando))}
      {total > POR_VEZ && (
        <div className="rolagem-fim" ref={fim}>
          <span className="pequeno mudo" aria-live="polite">{falta ? `Mostrando ${mostrando} de ${total} ${nome[1]}` : `${total === 1 ? 'O' : 'Todos os'} ${total} ${total === 1 ? nome[0] : nome[1]} na tela`}</span>
          {falta > 0 && <button type="button" className="btn btn-secundario" onClick={() => setQtd(q => q + POR_VEZ)}>Ver mais {Math.min(POR_VEZ, falta)}</button>}
        </div>
      )}
    </>
  );
}

/** Botão flutuante para voltar ao topo, aparece depois de rolar bastante. */
export function VoltarAoTopo() {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    const olhar = () => setVer(window.scrollY > window.innerHeight * 1.5);
    olhar();
    window.addEventListener('scroll', olhar, { passive: true });
    return () => window.removeEventListener('scroll', olhar);
  }, []);
  if (!ver) return null;
  return <button type="button" className="ir-topo" aria-label="Voltar ao topo" title="Voltar ao topo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Icone nome="topo" tam={22} /></button>;
}
