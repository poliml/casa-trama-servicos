// Tipos do gerador de dados fictícios (usado pelo seed e pelos testes).
/* eslint-disable @typescript-eslint/no-explicit-any */
export declare const LOJAS: { id: string; nome: string; curto: string }[];
export declare const SERVICOS: { id: string; nome: string; categoria: 'tapete' | 'estofado' | 'movel' | 'outro' }[];
export declare const EMPRESAS: any[];
export declare const PESSOAS: { nome: string; usuario: string; email: string; papel: 'admin' | 'resp' | 'vend' | 'func' | 'mot'; loja_id: string | null; status: 'pendente' | 'ativo' | 'recusado' }[];
export declare const REGIOES_CWB: [string, number][];
export declare const ENDERECOS_CWB: [string, string, number][];
export declare function endCwb(rua: string, bairro: string, numero: number): string;
export declare function gerarDados(agora?: number): any;
