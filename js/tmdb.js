// TMDB: consultas ao catálogo de filmes, sempre em português do Brasil.
import { lerChave } from './banco.js';

const API = 'https://api.themoviedb.org/3';
const IMAGENS = 'https://image.tmdb.org/t/p';

// Erro cuja mensagem já pode ser mostrada na tela.
export class ErroTmdb extends Error {}

async function consultar(caminho, parametros = {}, { sinal, chave = lerChave() } = {}) {
  if (!chave) throw new ErroTmdb('Falta a chave do TMDB. Cadastre-a em Ajustes.');

  const url = new URL(API + caminho);
  for (const [nome, valor] of Object.entries(parametros)) url.searchParams.set(nome, valor);

  // O TMDB fornece dois tipos de chave, e os dois servem: a curta ("API Key")
  // vai no endereço; a longa ("Token de leitura", com pontos) vai no cabeçalho.
  const headers = { Accept: 'application/json' };
  if (chave.includes('.')) headers.Authorization = `Bearer ${chave}`;
  else url.searchParams.set('api_key', chave);

  let resposta;
  try {
    resposta = await fetch(url, { headers, signal: sinal, cache: 'no-store' });
  } catch (erro) {
    if (erro.name === 'AbortError') throw erro;
    throw new ErroTmdb('Não consegui falar com o TMDB. Verifique a internet.');
  }
  if (resposta.status === 401) throw new ErroTmdb('O TMDB recusou a chave. Confira-a em Ajustes.');
  if (resposta.status === 404) throw Object.assign(new ErroTmdb('O TMDB não encontrou esse filme.'), { status: 404 });
  if (resposta.status === 429) throw new ErroTmdb('Muitas consultas seguidas. Espere um pouco e tente de novo.');
  if (!resposta.ok) throw new ErroTmdb(`O TMDB respondeu com erro ${resposta.status}. Tente mais tarde.`);
  return resposta.json();
}

export const testarChave = (chave) => consultar('/configuration', {}, { chave });

const anoDe = (data) => Number(data?.slice(0, 4)) || null;

export async function buscarFilmes(titulo, pagina, sinal) {
  const r = await consultar('/search/movie',
    { query: titulo, page: pagina, language: 'pt-BR', region: 'BR', include_adult: 'false' }, { sinal });
  return {
    temMais: r.page < r.total_pages,
    filmes: r.results.map((f) => ({
      tmdbId: f.id,
      titulo: f.title,
      tituloOriginal: f.original_title,
      ano: anoDe(f.release_date),
      cartaz: f.poster_path ?? '',
    })),
  };
}

// Uma só consulta traz os dados do filme e, com "credits", diretor e elenco.
export async function detalhesDoFilme(tmdbId) {
  const f = await consultar(`/movie/${tmdbId}`, { language: 'pt-BR', append_to_response: 'credits' });
  return {
    tmdbId: f.id,
    titulo: f.title,
    tituloOriginal: f.original_title,
    ano: anoDe(f.release_date),
    diretores: f.credits.crew.filter((p) => p.job === 'Director').map((p) => p.name),
    elenco: f.credits.cast.slice(0, 6).map((p) => p.name),
    duracao: f.runtime || null,
    generos: f.genres.map((g) => g.name),
    sinopse: f.overview ?? '',
    cartaz: f.poster_path ?? '',
    tmdbEm: Date.now(), // quando estes dados foram obtidos
  };
}

export const enderecoCartaz = (caminho, tamanho) => `${IMAGENS}/${tamanho}${caminho}`;
