import { useEffect, useState, type FormEvent } from 'react';
import { app } from '../data/sincronizacao';
import { PAPEIS, type Loja, type Papel, type Perfil } from '../domain/tipos';
import { Campo, Chips, Marca } from './comum';

export function NaoConfigurado() {
  return (
    <div className="entrada-tela">
      <div className="entrada-caixa">
        <Marca />
        <h1>Falta ligar o banco de dados</h1>
        <p>Este app usa o Supabase. Crie o arquivo <code>.env.local</code> com <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> (veja <code>.env.example</code>) ou configure essas variáveis no Netlify. O passo a passo está no README.</p>
      </div>
    </div>
  );
}

export function Login() {
  const [modo, setModo] = useState<'entrar' | 'cadastro' | 'enviado'>('entrar');
  const [f, setF] = useState({ nome: '', email: '', senha: '', senha2: '', loja: '', papel: 'vend' as Papel });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const muda = (k: keyof typeof f, v: string) => { setF(x => ({ ...x, [k]: v })); setErros(e => ({ ...e, [k]: '', geral: '' })); };

  useEffect(() => { if (modo === 'cadastro' && !lojas.length) app.backend.lojasPublicas().then(setLojas).catch(() => setErros({ geral: 'Sem internet: o cadastro precisa de conexão.' })); }, [modo, lojas.length]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) er.email = 'Informe um e-mail válido.';
    if (modo === 'entrar') {
      if (!f.senha) er.senha = 'Informe a senha.';
    } else {
      if (!f.nome.trim()) er.nome = 'Informe seu nome.';
      if (f.senha.length < 8) er.senha = 'A senha precisa de pelo menos 8 caracteres.';
      if (f.senha2 !== f.senha) er.senha2 = 'As senhas não conferem.';
      if (!f.loja) er.loja = 'Escolha a loja.';
    }
    if (Object.values(er).some(Boolean)) return setErros(er);
    setOcupado(true);
    try {
      if (modo === 'entrar') await app.backend.entrar(f.email.trim(), f.senha);
      else {
        await app.backend.cadastrar(f.email.trim(), f.senha, { nome: f.nome.trim(), papel: f.papel, loja_id: f.loja });
        if (!(await app.backend.sessao())) setModo('enviado');
      }
    } catch (x) {
      setErros({ geral: navigator.onLine ? String((x as Error).message) : 'Sem internet. Entrar pela primeira vez precisa de conexão.' });
    } finally {
      setOcupado(false);
    }
  }

  if (modo === 'enviado') return (
    <div className="entrada-tela"><div className="entrada-caixa">
      <Marca />
      <h1>Cadastro enviado</h1>
      <p>Confirme seu e-mail pelo link que enviamos. Depois, o responsável da loja ou o administrador libera o seu acesso.</p>
      <button className="btn btn-secundario" onClick={() => setModo('entrar')}>Voltar para entrar</button>
    </div></div>
  );

  const cadastro = modo === 'cadastro';
  return (
    <div className="entrada-tela">
      <form className="entrada-caixa" onSubmit={enviar} noValidate>
        <Marca />
        <div>
          <div className="sobretitulo">Serviços de lavagem e reparo</div>
          <h1>{cadastro ? 'Pedir acesso' : 'Bom te ver de volta'}</h1>
          <p className="mudo">{cadastro ? 'Seu acesso é liberado pelo responsável da loja ou pelo administrador.' : 'Entre para acompanhar os serviços da sua loja.'}</p>
        </div>
        {cadastro && <Campo rotulo="Nome" erro={erros.nome}><input className="entrada" autoComplete="name" value={f.nome} onChange={e => muda('nome', e.target.value)} /></Campo>}
        <Campo rotulo="E-mail" erro={erros.email}><input className="entrada" type="email" autoComplete="email" value={f.email} onChange={e => muda('email', e.target.value)} /></Campo>
        <Campo rotulo="Senha" erro={erros.senha}><input className="entrada" type="password" autoComplete={cadastro ? 'new-password' : 'current-password'} value={f.senha} onChange={e => muda('senha', e.target.value)} /></Campo>
        {cadastro && <>
          <Campo rotulo="Confirmar senha" erro={erros.senha2}><input className="entrada" type="password" autoComplete="new-password" value={f.senha2} onChange={e => muda('senha2', e.target.value)} /></Campo>
          <Campo rotulo="Loja" erro={erros.loja}><Chips rotulo="Loja" opcoes={lojas.map(l => ({ v: l.id, t: l.curto }))} valor={f.loja} aoMudar={v => muda('loja', v)} /></Campo>
          <Campo rotulo="Função"><Chips rotulo="Função" opcoes={(['vend', 'func', 'mot', 'resp'] as Papel[]).map(p => ({ v: p, t: PAPEIS[p] }))} valor={f.papel} aoMudar={v => muda('papel', v)} /></Campo>
        </>}
        {erros.geral && <div className="erro" role="alert">{erros.geral}</div>}
        <button className="btn btn-primario btn-bloco" disabled={ocupado}>{ocupado ? 'Aguarde…' : cadastro ? 'Enviar cadastro' : 'Entrar'}</button>
        <button type="button" className="btn btn-fantasma" onClick={() => { setModo(cadastro ? 'entrar' : 'cadastro'); setErros({}); }}>
          {cadastro ? 'Já tenho conta · Entrar' : 'Primeiro acesso? Pedir cadastro'}
        </button>
      </form>
    </div>
  );
}

export function AguardandoAprovacao({ perfil }: { perfil: Perfil | null }) {
  const recusado = perfil?.status === 'recusado';
  return (
    <div className="entrada-tela"><div className="entrada-caixa">
      <Marca />
      <h1>{recusado ? 'Cadastro não aprovado' : 'Aguardando aprovação'}</h1>
      <p>{recusado
        ? 'Seu cadastro não foi aprovado. Fale com o responsável da sua loja.'
        : `Olá${perfil ? ', ' + perfil.nome : ''}! O responsável da loja ou o administrador precisa liberar o seu acesso${perfil ? ' como ' + PAPEIS[perfil.papel] : ''}.`}</p>
      {!recusado && <button className="btn btn-primario" onClick={() => void app.sincronizar()}>Verificar de novo</button>}
      <button className="btn btn-secundario" onClick={() => void app.sair()}>Sair</button>
    </div></div>
  );
}
