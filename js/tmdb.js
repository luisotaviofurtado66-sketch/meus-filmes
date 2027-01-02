// TMDB: consultas ao catálogo de filmes, sempre em inglês.
// A busca também encontra o filme quando você digita o título em português.
import { lerChave } from './banco.js';

const API = 'https://api.themoviedb.org/3';
const IDIOMA = 'en-US';
const IMAGENS = 'https://image.tmdb.org/t/p';

// Erro cuja mensagem já pode ser mostrada na tela.
export class ErroTmdb extends Error {}

async function consultar(caminho, parametros = {}, { sinal, chave = lerChave() } = {}) {
  if (!chave) throw new ErroTmdb('The TMDB key is missing. Add it in Settings.');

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
    throw new ErroTmdb('Could not reach TMDB. Check your internet connection.');
  }
  if (resposta.status === 401) throw new ErroTmdb('TMDB rejected the key. Check it in Settings.');
  if (resposta.status === 404) throw Object.assign(new ErroTmdb('TMDB could not find this movie.'), { status: 404 });
  if (resposta.status === 429) throw new ErroTmdb('Too many requests in a row. Wait a moment and try again.');
  if (!resposta.ok) throw new ErroTmdb(`TMDB answered with error ${resposta.status}. Try again later.`);
  return resposta.json();
}

export const testarChave = (chave) => consultar('/configuration', {}, { chave });

const anoDe = (data) => Number(data?.slice(0, 4)) || null;

export async function buscarFilmes(titulo, pagina, sinal) {
  const r = await consultar('/search/movie',
    { query: titulo, page: pagina, language: IDIOMA, include_adult: 'false' }, { sinal });
  return {
    temMais: r.page < r.total_pages,
    filmes: r.results.map((f) => ({
      tmdbId: f.id,
      titulo: tituloLatino(f.title),
      tituloOriginal: f.original_title,
      ano: anoDe(f.release_date),
      cartaz: f.poster_path ?? '',
    })),
  };
}

// Há letras de outro alfabeto (cirílico, japonês, árabe...)? Acentos não contam.
const temOutroAlfabeto = (texto) => /(?!\p{Script=Latin})\p{L}/u.test(texto);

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

// Título sem tradução no TMDB vem no alfabeto original.
const tituloLatino = (titulo) => (temOutroAlfabeto(titulo) ? deCirilico(titulo) : titulo);

// Mesmo em inglês, o TMDB às vezes só tem o nome no alfabeto original. Aqui se
// tenta a conversão do cirílico e, depois, os apelidos da pessoa no TMDB.
// Se nada servir, fica o nome original.
async function nomeLatino(pessoa) {
  if (!temOutroAlfabeto(pessoa.name)) return pessoa.name;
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
  const f = await consultar(`/movie/${tmdbId}`, { language: IDIOMA, append_to_response: 'credits' });
  const direcao = f.credits.crew.filter((p) => p.job === 'Director');
  const atores = f.credits.cast.slice(0, 6);

  const nomes = (pessoas) => Promise.all(pessoas.map(nomeLatino));

  return {
    tmdbId: f.id,
    titulo: tituloLatino(f.title),
    tituloOriginal: f.original_title,
    ano: anoDe(f.release_date),
    diretores: await nomes(direcao),
    idsDiretores: direcao.map((p) => p.id), // mesma ordem dos nomes
    elenco: await nomes(atores),
    idsElenco: atores.map((p) => p.id),
    duracao: f.runtime || null,
    generos: f.genres.map((g) => g.name),
    sinopse: f.overview ?? '',
    cartaz: f.poster_path ?? '',
    tmdbEm: Date.now(), // quando estes dados foram obtidos
  };
}

// Dados de uma pessoa e sua carreira no cinema, do filme mais novo ao mais antigo.
export async function detalhesDaPessoa(pessoaId) {
  const p = await consultar(`/person/${pessoaId}`, { language: IDIOMA, append_to_response: 'movie_credits' });

  // Quem dirige e atua no mesmo filme aparece em várias linhas: junta por filme.
  const filmes = new Map();
  const juntar = (credito, papel) => {
    if (!filmes.has(credito.id)) {
      filmes.set(credito.id, {
        tmdbId: credito.id, titulo: tituloLatino(credito.title), data: credito.release_date ?? '', papeis: [],
      });
    }
    const { papeis } = filmes.get(credito.id);
    if (!papeis.includes(papel)) papeis.push(papel);
  };
  for (const c of p.movie_credits.crew) if (c.job !== 'Thanks') juntar(c, c.job);
  for (const c of p.movie_credits.cast) juntar(c, c.character ? `as ${deCirilico(c.character)}` : 'Cast');

  return {
    nome: await nomeLatino(p),
    foto: p.profile_path ?? '',
    area: p.known_for_department ?? '',
    nascimento: p.birthday ?? '',
    morte: p.deathday ?? '',
    local: p.place_of_birth ?? '',
    biografia: p.biography ?? '',
    filmes: [...filmes.values()].sort((a, b) => b.data.localeCompare(a.data))
      .map(({ data, ...filme }) => ({ ...filme, ano: anoDe(data) })),
  };
}

export const enderecoCartaz = (caminho, tamanho) => `${IMAGENS}/${tamanho}${caminho}`;
