// Formato dos dados, igual às tabelas do Supabase (supabase/migrations).

export type Papel = 'admin' | 'resp' | 'vend' | 'func' | 'mot';
export type StatusCadastro = 'pendente' | 'ativo' | 'recusado';
export type Categoria = 'tapete' | 'estofado' | 'movel' | 'outro';
export type Etapa = 'retirada' | 'enviado' | 'servico' | 'pronto' | 'recebido' | 'entregue' | 'cancelado';
export type Logistica = 'loja' | 'motorista';

export interface Loja { id: string; nome: string; curto: string }

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  loja_id: string | null;
  status: StatusCadastro;
  criado_em: string;
}

export interface Servico { id: string; nome: string; categoria: Categoria }

export interface Empresa {
  id: string;
  nome: string;
  telefone: string;
  interna: boolean;
  lojas: string[];
}

export interface Oferta {
  empresa_id: string;
  servico_id: string;
  dias: number;
  dias_uteis: boolean;
  tipos: string[];
}

export interface Pedido {
  id: string;
  numero: string;
  loja_id: string;
  vendedor_id: string;
  cliente_nome: string;
  cliente_tel: string;
  cliente_end: string;
  logistica: Logistica;
  criado_em: string;
}

export interface Item {
  id: string;
  pedido_id: string;
  servico_id: string;
  tipo: string;
  lacre: string;
  descricao: string;
  empresa_id: string | null;
  prestador: string;
  interno: boolean;
  prazo_dias: number;
  prazo_uteis: boolean;
  etapa: Etapa;
  etapa_em: string;
  criado_em: string;
}

export interface Evento {
  id: string;
  item_id: string;
  etapa: Etapa;
  em: string;
  por_nome: string;
  por_id: string | null;
}

export type Momento = 'antes' | 'depois';
/** momento: antes da lavagem (cadastro, retirada) ou depois (volta da empresa). Fotos antigas no aparelho podem vir sem ele. */
export interface Foto { id: string; item_id: string; caminho: string; criado_em: string; momento?: Momento }

/** Problema encontrado quando o item volta da empresa. */
export interface Ocorrencia {
  id: string;
  item_id: string;
  problemas: string[];
  obs: string;
  por_nome: string;
  por_id: string | null;
  criado_em: string;
}

export interface Followup {
  id: string;
  item_id: string;
  data: string;            // AAAA-MM-DD
  por_nome: string;
  por_id: string | null;
  motivo: string;
  obs: string;
  novo_prazo: string | null; // AAAA-MM-DD
  criado_em: string;
}

/** Tudo que o aparelho guarda para funcionar sem internet. */
export interface Dados {
  lojas: Loja[];
  perfis: Perfil[];
  servicos: Servico[];
  empresas: Empresa[];
  ofertas: Oferta[];
  pedidos: Pedido[];
  itens: Item[];
  eventos: Evento[];
  fotos: Foto[];
  followups: Followup[];
  ocorrencias: Ocorrencia[];
  lidos: string[];
}

export const dadosVazios = (): Dados => ({
  lojas: [], perfis: [], servicos: [], empresas: [], ofertas: [], pedidos: [], itens: [], eventos: [], fotos: [], followups: [], ocorrencias: [], lidos: [],
});

export const PAPEIS: Record<Papel, string> = {
  admin: 'Administrador', resp: 'Responsável da loja', vend: 'Vendedor', func: 'Funcionário', mot: 'Motorista',
};
export const CATEGORIAS: Record<Categoria, string> = { tapete: 'Tapete', estofado: 'Estofado', movel: 'Móvel', outro: 'Outro' };
export const TIPOS_TAPETE = ['Sintético', 'Persa', 'Lã', 'Couro', 'Outro'];
export const ETAPAS: Record<Etapa, string> = {
  retirada: 'Aguardando retirada', enviado: 'Enviado', servico: 'Em serviço', pronto: 'Pronto',
  recebido: 'Recebido na loja', entregue: 'Entregue', cancelado: 'Cancelado',
};
export const ACOES: Partial<Record<Etapa, string>> = {
  enviado: 'Marcar como enviado', servico: 'Marcar em serviço', pronto: 'Marcar como pronto',
  recebido: 'Marcar recebido na loja', entregue: 'Marcar entregue ao cliente',
};
export const PROBLEMAS = ['Mancha', 'Rasgo ou furo', 'Desbotou', 'Franja danificada', 'Encolheu ou deformou', 'Sujeira não saiu', 'Cheiro', 'Outro'];
export const MOTIVOS = ['Fila na empresa', 'Falta de insumo', 'Dano ou retrabalho', 'Transporte', 'Aguardando aprovação do cliente', 'Outro'];
