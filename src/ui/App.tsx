import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { app, useApp } from '../data/sincronizacao';
import { avisosPara, naoLidos } from '../domain/avisos';
import { naoLidas as mensagensNaoLidas } from '../domain/chat';
import type { Perfil as TPerfil } from '../domain/tipos';
import { Icone, Marca, NavCtx, ToastProvider, VoltarAoTopo, type Aba, type Nav } from './comum';
import { AguardandoAprovacao, Login, NaoConfigurado, NovaSenha } from './Entrada';
import { Agenda } from './telas/Agenda';
import { Avisos } from './telas/Avisos';
import { Empresas } from './telas/Empresas';
import { Inicio } from './telas/Inicio';
import { NovoPedido } from './telas/NovoPedido';
import { PedidoDetalhe } from './telas/Pedido';
import { Painel } from './telas/Painel';
import { Pedidos } from './telas/Pedidos';
import { Perfil } from './telas/Perfil';

function abasDo(eu: TPerfil): { aba: Aba; rotulo: string; curto: string }[] {
  return [
    { aba: 'inicio', rotulo: eu.papel === 'mot' ? 'Entregas' : 'Início', curto: eu.papel === 'mot' ? 'Entregas' : 'Início' },
    ...(eu.papel !== 'mot' ? [{ aba: 'pedidos' as const, rotulo: 'Pedidos', curto: 'Pedidos' }] : []),
    { aba: 'agenda', rotulo: eu.papel === 'mot' ? 'Minha rota' : 'Agenda de visitas', curto: eu.papel === 'mot' ? 'Rota' : 'Agenda' },
    { aba: 'avisos', rotulo: 'Avisos', curto: 'Avisos' },
    ...(eu.papel === 'admin' ? [{ aba: 'painel' as const, rotulo: 'Painel de qualidade', curto: 'Painel' }, { aba: 'empresas' as const, rotulo: 'Empresas e serviços', curto: 'Empresas' }] : []),
    { aba: 'perfil', rotulo: 'Perfil', curto: 'Perfil' },
  ];
}

function Casca({ eu }: { eu: TPerfil }) {
  const { dados } = useApp();
  const [nav, setNav] = useState<Nav>({ aba: 'inicio', tela: 'principal' });
  // Ao abrir um pedido a lista fica montada (escondida) e guarda onde a pessoa estava; ao voltar, a rolagem é restaurada.
  const posicao = useRef(0);
  const telaAnterior = useRef(nav.tela);
  const ir = useCallback((n: Partial<Nav>) => {
    if (n.aba) posicao.current = 0; // trocar de aba começa do topo
    else if (telaAnterior.current === 'principal' && n.tela && n.tela !== 'principal') posicao.current = window.scrollY;
    setNav(atual => ({ ...atual, ...n, loja: n.aba ? n.loja : atual.loja }));
    window.scrollTo(0, 0);
  }, []);
  useLayoutEffect(() => {
    if (nav.tela === 'principal' && telaAnterior.current !== 'principal') window.scrollTo(0, posicao.current);
    telaAnterior.current = nav.tela;
  }, [nav.tela]);
  const abas = abasDo(eu);
  const pendentes = naoLidos(avisosPara(dados, eu), dados.lidos);
  const conversasNovas = mensagensNaoLidas(dados, eu);
  // Menu lateral (computador) pode ficar recolhido, só com os ícones; a escolha fica salva neste aparelho.
  const [recolhido, setRecolhido] = useState(() => localStorage.getItem('menu-recolhido') === '1');
  const alternarMenu = () => setRecolhido(r => { localStorage.setItem('menu-recolhido', r ? '0' : '1'); return !r; });

  // Botão voltar do celular fecha o pedido aberto em vez de sair do app
  useEffect(() => {
    if (nav.tela === 'principal') return;
    history.pushState({ tela: nav.tela }, '');
    const voltar = () => setNav(a => ({ ...a, tela: 'principal' }));
    window.addEventListener('popstate', voltar);
    return () => window.removeEventListener('popstate', voltar);
  }, [nav.tela, nav.pedidoId]);

  let sobre = null, tela;
  if (nav.tela === 'pedido' && nav.pedidoId) sobre = <PedidoDetalhe key={nav.pedidoId} eu={eu} pedidoId={nav.pedidoId} />;
  else if (nav.tela === 'novo') sobre = <NovoPedido eu={eu} />;
  if (nav.aba === 'pedidos') tela = <Pedidos key={nav.loja ?? 'todas'} eu={eu} />;
  else if (nav.aba === 'agenda') tela = <Agenda eu={eu} />;
  else if (nav.aba === 'avisos') tela = <Avisos eu={eu} />;
  else if (nav.aba === 'painel' && eu.papel === 'admin') tela = <Painel />;
  else if (nav.aba === 'empresas' && eu.papel === 'admin') tela = <Empresas />;
  else if (nav.aba === 'perfil') tela = <Perfil eu={eu} />;
  else tela = <Inicio eu={eu} />;

  const botao = (a: (typeof abas)[number], lateral: boolean) => (
    <button key={a.aba} className={`aba${nav.aba === a.aba && nav.tela === 'principal' ? ' ativa' : ''}`} aria-current={nav.aba === a.aba ? 'page' : undefined}
      title={lateral && recolhido ? a.rotulo : undefined} aria-label={lateral && recolhido ? a.rotulo : undefined}
      onClick={() => ir({ aba: a.aba, tela: 'principal' })}>
      <Icone nome={a.aba} tam={22} /><span className="aba-rotulo">{lateral ? a.rotulo : a.curto}</span>
      {a.aba === 'avisos' && pendentes > 0 && <span className="selo" aria-label={`${pendentes} não lidos`}>{pendentes}</span>}
      {a.aba === 'agenda' && conversasNovas > 0 && <span className="selo" aria-label={`${conversasNovas} mensagens novas`}>{conversasNovas}</span>}
    </button>
  );

  return (
    <NavCtx.Provider value={{ nav, ir }}>
      <div className={`app${recolhido ? ' menu-recolhido' : ''}`}>
        <nav className="lateral" aria-label="Menu">
          <Marca />
          {abas.map(a => botao(a, true))}
          <button type="button" className="aba recolher" onClick={alternarMenu} aria-expanded={!recolhido}
            title={recolhido ? 'Expandir menu' : 'Recolher menu'} aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}>
            <Icone nome={recolhido ? 'expandir' : 'recolher'} tam={22} /><span className="aba-rotulo">Recolher menu</span>
          </button>
        </nav>
        <main className="conteudo"><div hidden={!!sobre}>{tela}</div>{sobre}</main>
        <VoltarAoTopo />
        <nav className="abas" aria-label="Menu">{abas.map(a => botao(a, false))}</nav>
      </div>
    </NavCtx.Provider>
  );
}

export default function App() {
  const s = useApp();
  let conteudo;
  if (!app.backend.configurado) conteudo = <NaoConfigurado />;
  else if (!s.carregado) conteudo = <div className="entrada-tela"><Marca /></div>;
  else if (s.recuperacao === 'nova-senha' && s.sessao) conteudo = <NovaSenha />;
  else if (!s.sessao) conteudo = <Login key={s.recuperacao ?? 'login'} linkInvalido={s.recuperacao === 'link-invalido'} />;
  else if (!s.perfil) conteudo = s.sincronizando || s.online ? <div className="entrada-tela"><div className="entrada-caixa"><Marca /><p>Carregando seu cadastro…</p></div></div> : <AguardandoAprovacao perfil={null} />;
  else if (s.perfil.status !== 'ativo') conteudo = <AguardandoAprovacao perfil={s.perfil} />;
  else conteudo = <Casca eu={s.perfil} />;
  return <ToastProvider>{conteudo}</ToastProvider>;
}
