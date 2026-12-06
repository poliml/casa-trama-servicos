import { useState } from 'react';
import { app, uid, useApp } from '../../data/sincronizacao';
import { prazoTexto } from '../../domain/regras';
import { CATEGORIAS, TIPOS_TAPETE, type Categoria, type Empresa, type Oferta } from '../../domain/tipos';
import { Campo, Chips, Icone, Janela, PilulaSinc, useToast } from '../comum';

type OfertaForm = { ligada: boolean; dias: string; uteis: boolean; tipos: string[] };

function JanelaEmpresa({ empresa, aoFechar }: { empresa: Empresa | null; aoFechar: () => void }) {
  const { dados } = useApp();
  const toast = useToast();
  const inicial: Record<string, OfertaForm> = {};
  dados.ofertas.filter(o => o.empresa_id === empresa?.id).forEach(o => { inicial[o.servico_id] = { ligada: true, dias: String(o.dias), uteis: o.dias_uteis, tipos: o.tipos }; });
  const [f, setF] = useState({ nome: empresa?.nome ?? '', telefone: empresa?.telefone ?? '', lojas: empresa?.lojas ?? [] as string[], ofertas: inicial });
  const [novo, setNovo] = useState({ nome: '', cat: 'outro' as Categoria });
  const [erros, setErros] = useState<Record<string, string>>({});
  const of = (id: string): OfertaForm => f.ofertas[id] ?? { ligada: false, dias: '', uteis: false, tipos: [] };
  const mudaOf = (id: string, p: Partial<OfertaForm>) => { setF(x => ({ ...x, ofertas: { ...x.ofertas, [id]: { ...of(id), ...p } } })); setErros(e => ({ ...e, ofertas: '' })); };

  const salvar = () => {
    const er: Record<string, string> = {};
    if (!f.nome.trim()) er.nome = 'Informe o nome.';
    if (!f.lojas.length) er.lojas = 'Escolha pelo menos uma loja.';
    const ligadas = Object.entries(f.ofertas).filter(([, o]) => o.ligada);
    if (!ligadas.length) er.ofertas = 'Marque pelo menos um serviço.';
    else if (ligadas.some(([, o]) => !(parseInt(o.dias, 10) > 0))) er.ofertas = 'Informe o prazo (em dias) de cada serviço marcado.';
    if (Object.keys(er).length) return setErros(er);
    const id = empresa?.id ?? uid();
    const ofertas: Oferta[] = ligadas.map(([servico_id, o]) => ({ empresa_id: id, servico_id, dias: parseInt(o.dias, 10), dias_uteis: o.uteis, tipos: o.tipos }));
    void app.executar({ tipo: 'empresa', empresa: { id, nome: f.nome.trim(), telefone: f.telefone.trim(), interna: empresa?.interna ?? false, lojas: f.lojas }, ofertas });
    toast(empresa ? 'Empresa atualizada' : 'Empresa cadastrada');
    aoFechar();
  };

  return (
    <Janela titulo={empresa ? 'Editar empresa' : 'Nova empresa'} aoFechar={aoFechar}>
      {empresa?.interna && <p className="pequeno mudo" style={{ margin: 0 }}>Serviços feitos pela equipe da própria loja.</p>}
      <Campo rotulo="Nome da empresa" erro={erros.nome}><input className="entrada" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} /></Campo>
      {!empresa?.interna && <Campo rotulo="Telefone (opcional)"><input className="entrada" type="tel" value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} /></Campo>}
      <Campo rotulo="Atende as lojas" erro={erros.lojas}>
        <Chips rotulo="Lojas" opcoes={dados.lojas.map(l => ({ v: l.id, t: l.curto }))} valor={f.lojas} aoMudar={v => setF({ ...f, lojas: f.lojas.includes(v) ? f.lojas.filter(x => x !== v) : [...f.lojas, v] })} />
      </Campo>
      <div className="campo">
        <span className="rotulo">Serviços oferecidos e prazo</span>
        {dados.servicos.map(s => {
          const o = of(s.id);
          return (
            <div key={s.id} className="cartao" style={{ background: o.ligada ? 'var(--ok-100)' : undefined, gap: 10 }}>
              <label className="linha" style={{ cursor: 'pointer', fontWeight: 600 }}>
                <input type="checkbox" checked={o.ligada} onChange={() => mudaOf(s.id, { ligada: !o.ligada, dias: o.dias || '7' })} style={{ width: 20, height: 20 }} />{s.nome}
              </label>
              {o.ligada && <>
                <div className="linha">
                  <input className="entrada" style={{ width: 90 }} inputMode="numeric" aria-label={`Prazo de ${s.nome}`} value={o.dias} onChange={e => mudaOf(s.id, { dias: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
                  <Chips rotulo="Tipo de dia" opcoes={[{ v: 'c', t: 'dias corridos' }, { v: 'u', t: 'dias úteis' }]} valor={o.uteis ? 'u' : 'c'} aoMudar={v => mudaOf(s.id, { uteis: v === 'u' })} />
                </div>
                {s.categoria === 'tapete' && <>
                  <span className="pequeno mudo">Tipos de tapete (nenhum marcado = todos)</span>
                  <Chips rotulo="Tipos de tapete" opcoes={TIPOS_TAPETE.map(t => ({ v: t, t }))} valor={o.tipos} aoMudar={t => mudaOf(s.id, { tipos: o.tipos.includes(t) ? o.tipos.filter(x => x !== t) : [...o.tipos, t] })} />
                </>}
              </>}
            </div>
          );
        })}
        {erros.ofertas && <div className="erro">{erros.ofertas}</div>}
      </div>
      <div className="cartao" style={{ background: 'var(--bg)' }}>
        <span className="rotulo">Criar outro serviço</span>
        <input className="entrada" placeholder="Ex.: Limpeza de cortina" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} />
        <Chips<Categoria> rotulo="Categoria" opcoes={(Object.keys(CATEGORIAS) as Categoria[]).map(c => ({ v: c, t: CATEGORIAS[c] }))} valor={novo.cat} aoMudar={c => setNovo({ ...novo, cat: c })} />
        <button className="btn btn-secundario" style={{ alignSelf: 'flex-start' }} onClick={() => {
          const nome = novo.nome.trim();
          if (!nome) return;
          const id = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + uid().slice(0, 4);
          void app.executar({ tipo: 'servico', servico: { id, nome, categoria: novo.cat } });
          mudaOf(id, { ligada: true, dias: '7' });
          setNovo({ nome: '', cat: 'outro' });
          toast(`Serviço “${nome}” criado`);
        }}>Criar serviço</button>
      </div>
      <div className="linha entre">
        {empresa && !empresa.interna ? <button className="btn btn-fantasma" onClick={() => {
          if (!window.confirm(`Excluir ${empresa.nome}? Os pedidos antigos mantêm o nome.`)) return;
          void app.executar({ tipo: 'empresa_excluir', id: empresa.id }); toast('Empresa excluída'); aoFechar();
        }}>Excluir empresa</button> : <span />}
        <div className="linha"><button className="btn btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar</button></div>
      </div>
    </Janela>
  );
}

export function Empresas() {
  const { dados } = useApp();
  const [editando, setEditando] = useState<Empresa | null | 'nova'>(null);
  const servico = (id: string) => dados.servicos.find(s => s.id === id);
  return (
    <>
      <div className="topo">
        <div><div className="sobretitulo">Administração</div><h1>Empresas e serviços</h1></div>
        <div className="linha"><PilulaSinc /><button className="btn btn-primario" onClick={() => setEditando('nova')}><Icone nome="mais" tam={18} />Nova empresa</button></div>
      </div>
      <div className="grade">
        {dados.empresas.map(e => (
          <div key={e.id} className="cartao">
            <div className="linha entre"><h3 className="quebra">{e.nome}</h3><button className="btn btn-secundario" onClick={() => setEditando(e)}>Editar</button></div>
            <span className="pequeno mudo">{e.interna ? 'Serviço feito pela equipe da loja' : e.telefone || 'Prestador externo'}</span>
            <div className="chips">{e.lojas.map(l => <span key={l} className="tag">{dados.lojas.find(x => x.id === l)?.curto ?? l}</span>)}</div>
            {dados.ofertas.filter(o => o.empresa_id === e.id).map(o => (
              <div key={o.servico_id} className="pequeno">
                <strong>{servico(o.servico_id)?.nome}</strong> · {prazoTexto(o.dias, o.dias_uteis)}
                {servico(o.servico_id)?.categoria === 'tapete' && <span className="mudo"> · {o.tipos.length ? o.tipos.join(', ') : 'todos os tipos'}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {editando && <JanelaEmpresa empresa={editando === 'nova' ? null : editando} aoFechar={() => setEditando(null)} />}
    </>
  );
}
