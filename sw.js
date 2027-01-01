// SERVICE WORKER: programa que o navegador mantém em segundo plano, entre o
// app e a internet. Guarda cópias para o app abrir sem conexão.

const PREFIXO = 'meus-filmes-';
const CACHE_APP = PREFIXO + 'app-v1';
const CACHE_CARTAZES = PREFIXO + 'cartazes-v1';
const ARQUIVOS = [
  './', 'estilo.css', 'manifest.webmanifest',
  'js/app.js', 'js/banco.js', 'js/tmdb.js', 'js/premios.js', 'js/backup.js', 'js/estatisticas.js',
  'icones/icone.svg', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/tmdb.svg',
];

self.addEventListener('install', (evento) => {
  self.skipWaiting();
  evento.waitUntil(caches.open(CACHE_APP)
    .then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Apaga só caches antigos deste app: outros sites seus no GitHub Pages
    // dividem o mesmo endereço e não podem ser afetados.
    for (const nome of await caches.keys()) {
      if (nome.startsWith(PREFIXO) && nome !== CACHE_APP && nome !== CACHE_CARTAZES) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === location.origin) evento.respondWith(arquivoDoApp(request));
  else if (url.href.startsWith('https://image.tmdb.org/t/p/w342/')) evento.respondWith(cartaz(request));
  // O resto, inclusive toda consulta à API do TMDB, passa direto e nada é
  // guardado. É assim que a chave nunca fica no cache.
});

// Arquivos do app: tenta a internet por 4 segundos; se falhar, usa a cópia.
async function arquivoDoApp(request) {
  const cache = await caches.open(CACHE_APP);
  try {
    const resposta = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
    if (resposta.ok) {
      await cache.put(request.url, resposta.clone());
      return resposta;
    }
    return (await cache.match(request.url)) ?? resposta;
  } catch {
    return (await cache.match(request.url))
      ?? (request.mode === 'navigate' ? await cache.match('./') : undefined)
      ?? Response.error();
  }
}

// Cartazes não mudam: usa a cópia e só baixa se ainda não houver.
async function cartaz(request) {
  const cache = await caches.open(CACHE_CARTAZES);
  const copia = await cache.match(request.url);
  if (copia) return copia;
  const resposta = await fetch(request);
  // Sem espaço para guardar? Mostra a imagem do mesmo jeito.
  if (resposta.ok) await cache.put(request.url, resposta.clone()).catch(() => {});
  return resposta;
}
