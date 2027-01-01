// BANCO: gravação e leitura no aparelho.
// Os filmes ficam no IndexedDB, um arquivo indexado dentro do navegador.
// A chave do TMDB fica em outro lugar (localStorage), separada de propósito:
// assim nenhuma rotina que lê filmes, como o backup, encontra a chave.

const NOME_BANCO = 'meus-filmes';
const TABELA = 'registros';
const LUGAR_DA_CHAVE = 'meus-filmes:chave-tmdb';

let conexao;

function abrir() {
  conexao ??= new Promise((ok, falha) => {
    const pedido = indexedDB.open(NOME_BANCO, 1);
    // Só executa na primeira vez: cria a tabela, indexada pelo campo "id".
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABELA, { keyPath: 'id' });
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => { conexao = undefined; falha(pedido.error); };
  });
  return conexao;
}

// Executa uma operação dentro de uma transação: ou grava tudo, ou nada.
async function transacao(modo, operacao) {
  const banco = await abrir();
  return new Promise((ok, falha) => {
    const t = banco.transaction(TABELA, modo);
    const pedido = operacao(t.objectStore(TABELA));
    t.oncomplete = () => ok(pedido?.result);
    t.onabort = t.onerror = () => falha(t.error);
  });
}

export const lerTodos = () => transacao('readonly', (t) => t.getAll());
export const ler = (id) => transacao('readonly', (t) => t.get(id));
export const excluir = (id) => transacao('readwrite', (t) => t.delete(id));
export const gravar = (registro) => gravarVarios([registro]);

export async function gravarVarios(registros) {
  await transacao('readwrite', (t) => { for (const r of registros) t.put(r); });
  // Pede ao navegador para não apagar os dados quando faltar espaço.
  navigator.storage?.persist?.().catch(() => {});
}

export const lerChave = () => localStorage.getItem(LUGAR_DA_CHAVE) ?? '';
export const gravarChave = (chave) => localStorage.setItem(LUGAR_DA_CHAVE, chave);
export const apagarChave = () => localStorage.removeItem(LUGAR_DA_CHAVE);
