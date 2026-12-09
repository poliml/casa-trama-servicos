import { app, useApp } from '../../data/sincronizacao';
import { avisosPara, ehNovo } from '../../domain/avisos';
import { relativo } from '../../domain/regras';
import type { Perfil } from '../../domain/tipos';
import { Icone, PilulaSinc, Rolagem, useNav, Vazio } from '../comum';

const cor = { chegou: 'var(--ok)', entrega: 'var(--accent)', retirada: 'var(--accent)', cadastro: '#8a7f73', atrasado: 'var(--accent-700)', problema: 'var(--accent-700)' } as const;

export function Avisos({ eu }: { eu: Perfil }) {
  const { dados } = useApp();
  const { ir } = useNav();
  const avisos = avisosPara(dados, eu);
  const naoLidos = avisos.filter(a => ehNovo(a, dados.lidos));
  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">{eu.papel === 'vend' ? 'Seus pedidos' : 'Sua rotina'}</div><h1>Avisos</h1></div>
        <div className="linha"><PilulaSinc />{naoLidos.length > 0 && <button className="btn btn-secundario" onClick={() => void app.executar({ tipo: 'lido', chaves: naoLidos.map(a => a.chave) })}>Marcar como lidos</button>}</div>
      </div>
      {avisos.length ? <Rolagem itens={avisos} nome={['aviso', 'avisos']}>{vis => <div className="lista" style={{ maxWidth: 720 }}>
        {vis.map(a => {
          const novo = ehNovo(a, dados.lidos);
          return (
            <button key={a.chave} className={`cartao${novo ? ' ok' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onClick={() => {
              if (novo) void app.executar({ tipo: 'lido', chaves: [a.chave] });
              if (a.pedidoId) ir({ tela: 'pedido', pedidoId: a.pedidoId });
              else ir({ aba: 'inicio', tela: 'principal' });
            }}>
              <span style={{ width: 42, height: 42, borderRadius: '50%', background: cor[a.tipo], color: '#fff', display: 'grid', placeItems: 'center', flex: 'none' }}><Icone nome={a.tipo === 'cadastro' ? 'perfil' : 'avisos'} tam={18} /></span>
              <span className="quebra" style={{ flex: 1 }}>
                <span className="linha entre"><strong>{a.titulo}</strong><span className="pequeno mudo">{a.tipo === 'atrasado' ? '' : relativo(a.em)}</span></span>
                <span className="pequeno">{a.texto}</span>
              </span>
              {novo && <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent)', flex: 'none' }} aria-label="Não lido" />}
            </button>
          );
        })}
      </div>}</Rolagem> : <div className="lista" style={{ maxWidth: 720 }}><Vazio>Tudo em dia. Os avisos importantes para você aparecem aqui.</Vazio></div>}
    </>
  );
}
