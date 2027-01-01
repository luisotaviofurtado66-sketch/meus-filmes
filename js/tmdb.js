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

// Há letras de outro alfabeto (cirílico, japonês, árabe...)? Acentos não contam.
export const temOutroAlfabeto = (texto) => /(?!\p{Script=Latin})\p{L}/u.test(texto);

const CIRILICO = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u',
};

// Troca letra por letra: "Андрей" vira "Andrey".
const deCirilico = (texto) => [...texto.normalize('NFC')].map((letra) => {
  const troca = CIRILICO[letra.toLowerCase()];
  if (troca === undefined) return letra;
  return letra === letra.toLowerCase() ? troca : troca.charAt(0).toUpperCase() + troca.slice(1);
}).join('');

// Nome em letras latinas. Tenta, nesta ordem: o nome da consulta em português,
// o da consulta em inglês, a conversão do cirílico e os apelidos no TMDB.
// Se nada servir, fica o nome original.
async function nomeLatino(pessoa, nomesEmIngles) {
  for (const nome of [pessoa.name, nomesEmIngles.get(pessoa.id)]) {
    if (nome && !temOutroAlfabeto(nome)) return nome;
  }
  const convertido = deCirilico(pessoa.name);
  if (!temOutroAlfabeto(convertido)) return convertido;
  try {
    const { also_known_as: apelidos } = await consultar(`/person/${pessoa.id}`);
    return apelidos.find((a) => a && !temOutroAlfabeto(a)) ?? pessoa.name;
  } catch {
    return pessoa.name; // um nome não pode impedir o cadastro do filme
  }
}

// Uma só consulta traz os dados do filme e, com "credits", diretor e elenco.
export async function detalhesDoFilme(tmdbId) {
  const f = await consultar(`/movie/${tmdbId}`, { language: 'pt-BR', append_to_response: 'credits' });
  const direcao = f.credits.crew.filter((p) => p.job === 'Director');
  const atores = f.credits.cast.slice(0, 6);

  // Só se algo veio em outro alfabeto: consulta também a versão em inglês.
  let titulo = f.title;
  const nomesEmIngles = new Map();
  if ([titulo, ...[...direcao, ...atores].map((p) => p.name)].some(temOutroAlfabeto)) {
    const ingles = await consultar(`/movie/${tmdbId}`, { language: 'en-US', append_to_response: 'credits' });
    for (const p of [...ingles.credits.crew, ...ingles.credits.cast]) nomesEmIngles.set(p.id, p.name);
    if (temOutroAlfabeto(titulo) && !temOutroAlfabeto(ingles.title)) titulo = ingles.title;
  }
  const nomes = (pessoas) => Promise.all(pessoas.map((p) => nomeLatino(p, nomesEmIngles)));

  return {
    tmdbId: f.id,
    titulo,
    tituloOriginal: f.original_title,
    ano: anoDe(f.release_date),
    diretores: await nomes(direcao),
    elenco: await nomes(atores),
    duracao: f.runtime || null,
    generos: f.genres.map((g) => g.name),
    sinopse: f.overview ?? '',
    cartaz: f.poster_path ?? '',
    tmdbEm: Date.now(), // quando estes dados foram obtidos
  };
}

export const enderecoCartaz = (caminho, tamanho) => `${IMAGENS}/${tamanho}${caminho}`;
