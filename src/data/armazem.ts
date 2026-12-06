// Guarda no aparelho (IndexedDB) os dados, a fila de envio e as fotos.
import { openDB, type IDBPDatabase } from 'idb';

let banco: Promise<IDBPDatabase> | null = null;
const abrir = () => (banco ??= openDB('casa-trama', 1, {
  upgrade(db) {
    db.createObjectStore('kv');
    db.createObjectStore('fotos');
  },
}));

export const armazem = {
  async ler<T>(chave: string): Promise<T | undefined> { return (await abrir()).get('kv', chave) as Promise<T | undefined>; },
  async gravar(chave: string, valor: unknown) { await (await abrir()).put('kv', valor, chave); },
  async apagar(chave: string) { await (await abrir()).delete('kv', chave); },
  async lerFoto(id: string): Promise<Blob | undefined> { return (await abrir()).get('fotos', id) as Promise<Blob | undefined>; },
  async gravarFoto(id: string, b: Blob) { await (await abrir()).put('fotos', b, id); },
};
