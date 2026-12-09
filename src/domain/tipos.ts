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

export type Momento = 'antes' | 'depois' | 'entrega';
/** momento: antes da lavagem (coleta), depois (volta da empresa) ou na entrega ao cliente. Fotos antigas no aparelho podem vir sem ele. */
export interface Foto { id: string; item_id: string; caminho: string; criado_em: string; momento?: Momento }

/** Onde o problema apareceu: na volta da empresa ou na entrega ao cliente. */
export type MomentoOcorrencia = 'volta' | 'entrega';

/** Problema encontrado quando o item volta da empresa ou na entrega ao cliente. */
export interface Ocorrencia {
  id: string;
  item_id: string;
  /** registros antigos vêm sem: contam como 'volta' */
  momento?: MomentoOcorrencia;
  /** na entrega: o cliente não aceitou o item, que continua pronto na loja */
  recusado?: boolean;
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

// ---------- agenda de visitas (coleta, entrega e home test) ----------
export type TipoVisita = 'coleta' | 'entrega' | 'home_test';
export type Turno = 'manha' | 'tarde';
export type SituacaoVisita = 'marcada' | 'feita' | 'ausente' | 'cancelada';

/** Carro da logística: capacidade em minutos por turno (visitas + estrada). */
export interface Carro { id: string; nome: string; motorista_id: string | null; min_manha: number; min_tarde: number; ativo: boolean }

/** Região de bairros, com o tempo de carro da base até lá (sem API de mapa). */
export interface Regiao { id: string; nome: string; min_base: number; ativo: boolean }

/** Base de onde os carros saem e para onde voltam, e os tempos padrão. */
export interface ConfigLogistica {
  base_end: string;
  min_coleta: number;
  min_entrega: number;
  min_home_test: number;
  min_mesma_regiao: number;  // estrada entre duas paradas da mesma região
  min_sem_regiao: number;    // estrada de/para uma parada sem região
  inicio_manha: string; // HH:MM
  inicio_tarde: string; // HH:MM
}

export interface Visita {
  id: string;
  tipo: TipoVisita;
  pedido_id: string | null;
  loja_id: string;
  cliente_nome: string;
  cliente_tel: string;
  endereco: string;
  regiao_id: string | null;
  data: string;           // AAAA-MM-DD
  turno: Turno;
  carro_id: string;
  duracao_min: number;
  situacao: SituacaoVisita;
  obs: string;
  encaixe_motivo: string | null;
  criado_por: string | null;
  criado_por_nome: string;
  criado_em: string;
}

/** Mensagem da conversa de uma visita (texto, foto ou resposta pronta). */
export interface Mensagem {
  id: string;
  visita_id: string;
  autor_id: string;
  autor_nome: string;
  texto: string;
  foto_caminho: string | null;
  rapida: boolean;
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
  carros: Carro[];
  regioes: Regiao[];
  visitas: Visita[];
  logistica: ConfigLogistica | null;
  mensagens: Mensagem[];
  conversas: Record<string, string>;  // visita → até quando eu li a conversa
}

export const dadosVazios = (): Dados => ({
  lojas: [], perfis: [], servicos: [], empresas: [], ofertas: [], pedidos: [], itens: [], eventos: [], fotos: [], followups: [], ocorrencias: [], lidos: [], carros: [], regioes: [], visitas: [], logistica: null, mensagens: [], conversas: {},
});

export const PAPEIS: Record<Papel, string> = {
  admin: 'Administrador', resp: 'Responsável da loja', vend: 'Vendedor', func: 'Funcionário', mot: 'Motorista',
};
export const CATEGORIAS: Record<Categoria, string> = { tapete: 'Tapete', estofado: 'Estofado', movel: 'Móvel', outro: 'Outro' };
export const TIPOS_TAPETE = ['Sintético', 'Persa', 'Lã', 'Couro', 'Outro'];
export const ETAPAS: Record<Etapa, string> = {
  retirada: 'Aguardando coleta', enviado: 'Enviado', servico: 'Em serviço', pronto: 'Pronto',
  recebido: 'Recebido na loja', entregue: 'Entregue', cancelado: 'Cancelado',
};
export const ACOES: Partial<Record<Etapa, string>> = {
  enviado: 'Marcar como enviado', servico: 'Marcar em serviço', pronto: 'Marcar como pronto',
  recebido: 'Marcar recebido na loja', entregue: 'Marcar entregue ao cliente',
};
export const PROBLEMAS = ['Mancha', 'Rasgo ou furo', 'Desbotou', 'Franja danificada', 'Encolheu ou deformou', 'Sujeira não saiu', 'Cheiro', 'Outro'];
/** Problemas na entrega ao cliente (motorista ou funcionário). */
export const PROBLEMAS_ENTREGA = ['Cliente reclamou do resultado', 'Mancha ou sujeira', 'Rasgo, furo ou dano', 'Cheiro', 'Avaria no transporte', 'Item trocado ou faltando', 'Outro'];
export const MOTIVOS = ['Fila na empresa', 'Falta de insumo', 'Dano ou retrabalho', 'Transporte', 'Aguardando aprovação do cliente', 'Outro'];
export const TIPOS_VISITA: Record<TipoVisita, string> = { coleta: 'Coleta', entrega: 'Entrega', home_test: 'Home test' };
export const TURNOS: Record<Turno, string> = { manha: 'Manhã', tarde: 'Tarde' };
export const SITUACOES_VISITA: Record<SituacaoVisita, string> = { marcada: 'Marcada', feita: 'Feita', ausente: 'Cliente ausente', cancelada: 'Cancelada' };
