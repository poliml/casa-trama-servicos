import { app, useApp } from '../../data/sincronizacao';
import { descreverOp } from '../../data/ops';
import { fmtDataHora, relativo } from '../../domain/regras';
import { PAPEIS, type Perfil as TPerfil } from '../../domain/tipos';
import { PilulaSinc } from '../comum';

export function Perfil({ eu }: { eu: TPerfil }) {
  const s = useApp();
  const loja = s.dados.lojas.find(l => l.id === eu.loja_id);
  const sair = () => {
    if (s.fila.length && !window.confirm(`Há ${s.fila.length} alteração(ões) ainda não enviada(s). Se sair agora, elas serão perdidas. Sair mesmo assim?`)) return;
    void app.sair();
  };
  return (
    <>
      <div className="topo"><h1>Perfil</h1></div>
      <div className="lista" style={{ maxWidth: 620 }}>
        <div className="cartao" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <span style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--accent-100)', color: 'var(--accent-900)', display: 'grid', placeItems: 'center', fontFamily: 'var(--font-title)', fontSize: 28, flex: 'none' }}>{eu.nome.charAt(0)}</span>
          <div className="quebra">
            <h2>{eu.nome}</h2>
            <div className="pequeno mudo">{eu.email}</div>
            <div className="linha" style={{ marginTop: 6 }}><span className="tag verde">{PAPEIS[eu.papel]}</span><span className="tag">{eu.papel === 'admin' || eu.papel === 'mot' ? 'Todas as lojas' : loja?.nome}</span></div>
          </div>
        </div>

        <div className="cartao">
          <div className="linha entre"><strong>Sincronização</strong><PilulaSinc /></div>
          <span className="pequeno mudo">
            {s.online ? (s.ultimaSinc ? `Última sincronização há ${relativo(s.ultimaSinc)}. Todos os aparelhos veem os mesmos registros.` : 'Ainda não sincronizou.') : 'Sem internet. Pode continuar registrando: tudo é enviado quando a conexão voltar.'}
          </span>
          {s.fila.length > 0 && (
            <ul className="pequeno" style={{ margin: 0, paddingLeft: 18 }}>
              {s.fila.slice(0, 8).map(f => <li key={f.id}>{descreverOp(f.op)} · {fmtDataHora(f.criadaEm)}</li>)}
              {s.fila.length > 8 && <li>e mais {s.fila.length - 8}</li>}
            </ul>
          )}
          {s.erroSinc && <div className="erro">{s.erroSinc}</div>}
          <button className="btn btn-secundario" style={{ alignSelf: 'flex-start' }} disabled={s.sincronizando} onClick={() => void app.sincronizar()}>Sincronizar agora</button>
        </div>

        {s.falhas.length > 0 && (
          <div className="cartao destaque">
            <strong>Alterações recusadas pelo servidor</strong>
            <span className="pequeno">Estas alterações não foram aceitas (por exemplo, falta de permissão) e foram descartadas:</span>
            <ul className="pequeno" style={{ margin: 0, paddingLeft: 18 }}>{s.falhas.map((f, i) => <li key={i}>{f.descricao}: {f.motivo}</li>)}</ul>
            <button className="btn btn-secundario" style={{ alignSelf: 'flex-start' }} onClick={() => void app.limparFalhas()}>Limpar lista</button>
          </div>
        )}

        <button className="btn btn-secundario btn-bloco" onClick={sair}>Sair</button>
        <p className="pequeno mudo">Ao sair, os dados guardados neste aparelho são apagados. Para instalar o app no celular, use “Adicionar à tela inicial” no navegador.</p>
      </div>
    </>
  );
}
