// APP: programa principal. Desenha as telas e reage aos toques do usuário.
import * as banco from './banco.js';
import * as tmdb from './tmdb.js';
import { buscarPremios, buscarPremiosDaPessoa } from './premios.js';
import { montarBackup, lerBackup, compararBackup } from './backup.js';
import { calcular } from './estatisticas.js';

const tela = document.getElementById('tela');
const aviso = document.getElementById('aviso');

// ---------------------------------------------------------------- utilidades

// Cria um elemento da página. Textos entram sempre como texto puro, nunca como
// HTML, para que nada vindo de fora (TMDB ou backup) vire código.
function el(nome, atributos = {}, ...filhos) {
  const e = document.createElement(nome);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (chave.startsWith('on')) e.addEventListener(chave.slice(2), valor);
    else if (valor === true) e.setAttribute(chave, '');
    else if (valor !== false && valor != null) e.setAttribute(chave, valor);
  }
  e.append(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
  return e;
}

let relogioAviso;
function avisar(mensagem) {
  aviso.textContent = mensagem;
  clearTimeout(relogioAviso);
  relogioAviso = setTimeout(() => { aviso.textContent = ''; }, 5000);
}

const numero = (n, casas = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const textoNota = (n) => n.toLocaleString('en-US');
// Mês por extenso, para não confundir 03/02 com 02/03.
const dataPorExtenso = (iso) => (iso
  ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'No date');
const tempo = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim());
const semAcento = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function hoje() { // data local; toISOString daria a data de Greenwich
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function cartaz(filme, tamanho = 'w342', semFoto = 'No poster') {
  const moldura = el('div', { class: 'cartaz' });
  const semImagem = () => moldura.replaceChildren(semFoto);
  if (filme.cartaz) {
    moldura.append(el('img', {
      src: tmdb.enderecoCartaz(filme.cartaz, tamanho), alt: '', loading: 'lazy', crossorigin: 'anonymous', onerror: semImagem,
    }));
  } else semImagem();
  return moldura;
}

function estrelas(nota) {
  const cheias = el('span', { class: 'cheias' }, '★★★★★');
  cheias.style.width = `${(nota ?? 0) * 20}%`;
  return el('span', { class: 'estrelas', role: 'img', 'aria-label': `Rated ${textoNota(nota ?? 0)} out of 5` }, '★★★★★', cheias);
}

// Onde o filme foi visto. O texto vazio significa "não informado".
const LUGARES = { cinema: 'Cinema', streaming: 'Streaming' };

const campo = (id, rotulo, controle) => el('div', { class: 'campo' }, el('label', { for: id }, rotulo), controle);

// -------------------------------------------------------------- tela: lista

// Os filtros ficam na memória para continuarem valendo ao voltar da ficha.
const filtros = { texto: '', genero: '', ano: '', onde: '', nota: '', ordem: 'data' };

const ORDENS = {
  data: ['Recently watched', (a, b) => b.dataVista.localeCompare(a.dataVista) || b.alteradoEm - a.alteradoEm],
  nota: ['Highest rated', (a, b) => (b.nota ?? 0) - (a.nota ?? 0)],
  titulo: ['Title', (a, b) => a.titulo.localeCompare(b.titulo, 'en')],
  lancamento: ['Release year', (a, b) => (b.ano ?? 0) - (a.ano ?? 0)],
};

function filtrar(registros) {
  const palavras = semAcento(filtros.texto).split(/\s+/).filter(Boolean);
  return registros.filter((r) => {
    const tudo = semAcento([r.titulo, r.tituloOriginal, ...r.diretores, ...r.elenco, r.comentarios].join(' '));
    return palavras.every((p) => tudo.includes(p))
      && (!filtros.genero || r.generos.includes(filtros.genero))
      && (!filtros.ano || r.dataVista.startsWith(filtros.ano))
      && (!filtros.onde || r.onde === filtros.onde)
      && (!filtros.nota || (r.nota ?? 0) >= Number(filtros.nota));
  }).sort(ORDENS[filtros.ordem][1]);
}

async function telaLista() {
  const registros = await banco.lerTodos();
  if (!registros.length) {
    return [
      el('h1', {}, 'My Movies'),
      el('p', {}, 'Your diary is still empty.'),
      banco.lerChave()
        ? el('a', { class: 'botao principal', href: '#/adicionar' }, 'Add your first movie')
        : [el('p', {}, 'To search for movies, first add your free TMDB key.'),
          el('a', { class: 'botao principal', href: '#/config' }, 'Add the key')],
    ].flat();
  }

  const generos = [...new Set(registros.flatMap((r) => r.generos))].sort((a, b) => a.localeCompare(b, 'en'));
  const anos = [...new Set(registros.map((r) => r.dataVista.slice(0, 4)).filter(Boolean))].sort().reverse();
  // Um filtro pode apontar para algo que foi excluído.
  if (!generos.includes(filtros.genero)) filtros.genero = '';
  if (!anos.includes(filtros.ano)) filtros.ano = '';

  const contagem = el('p', { class: 'fraco', role: 'status' });
  const grade = el('ul', { class: 'grade' });

  function desenhar() {
    const achados = filtrar(registros);
    contagem.textContent = !achados.length ? 'No entries match these filters.'
      : achados.length === registros.length ? `${numero(registros.length)} ${registros.length === 1 ? 'entry' : 'entries'}`
        : `${numero(achados.length)} of ${numero(registros.length)} entries`;
    grade.replaceChildren(...achados.map((r) => el('li', {},
      el('a', { href: `#/filme/${r.id}` },
        cartaz(r),
        el('strong', {}, r.titulo),
        r.nota !== null && estrelas(r.nota),
        el('span', { class: 'fraco' }, dataPorExtenso(r.dataVista))))));
  }

  const seletor = (nome, rotulo, opcoes) => {
    const s = el('select', { onchange: () => { filtros[nome] = s.value; desenhar(); } },
      opcoes.map(([valor, texto]) => el('option', { value: valor, selected: valor === filtros[nome] }, texto)));
    return el('label', {}, rotulo, s);
  };
  const busca = el('input', {
    type: 'search', value: filtros.texto, placeholder: 'Title, director, cast or comment',
    'aria-label': 'Search my movies', oninput: () => { filtros.texto = busca.value; desenhar(); },
  });

  desenhar();
  return [
    el('h1', {}, 'My Movies'),
    busca,
    el('div', { class: 'filtros' },
      seletor('genero', 'Genre', [['', 'All'], ...generos.map((g) => [g, g])]),
      seletor('ano', 'Watched in', [['', 'Any year'], ...anos.map((a) => [a, a])]),
      seletor('onde', 'Where', [['', 'Anywhere'], ...Object.entries(LUGARES)]),
      seletor('nota', 'Rating', [['', 'Any'], ['5', '5'], ['4', '4 or more'], ['3', '3 or more'], ['2', '2 or more']]),
      seletor('ordem', 'Sort by', Object.entries(ORDENS).map(([valor, [texto]]) => [valor, texto]))),
    contagem,
    grade,
  ];
}

// ---------------------------------------------------------- tela: adicionar

let ultimaBusca = ''; // para voltar aos resultados sem digitar de novo

async function telaAdicionar() {
  if (!banco.lerChave()) {
    return [
      el('h1', {}, 'Add a movie'),
      el('p', {}, 'Search uses the TMDB catalog and needs your free key. You only add it once.'),
      el('a', { class: 'botao principal', href: '#/config' }, 'Add the key'),
    ];
  }

  const estado = el('p', { class: 'fraco', role: 'status' });
  const lista = el('ul', { class: 'resultados' });
  const mais = el('button', { type: 'button', hidden: true, onclick: () => buscar(pagina + 1) }, 'Show more');
  let pagina = 1;
  let espera;
  let emAndamento;

  async function buscar(novaPagina) {
    emAndamento?.abort(); // cancela a busca anterior, se ainda não respondeu
    const titulo = campoTitulo.value.trim();
    ultimaBusca = titulo;
    if (novaPagina === 1) { lista.replaceChildren(); mais.hidden = true; }
    if (titulo.length < 2) { estado.textContent = ''; return; }
    const controle = emAndamento = new AbortController();
    estado.textContent = 'Searching…';
    mais.disabled = true;
    try {
      const r = await tmdb.buscarFilmes(titulo, novaPagina, controle.signal);
      pagina = novaPagina;
      lista.append(...r.filmes.map((f) => el('li', {}, el('a', { href: `#/novo/${f.tmdbId}` },
        cartaz(f, 'w92'),
        el('span', {},
          el('strong', {}, f.titulo),
          el('span', { class: 'fraco' }, [f.ano ?? 'Year unknown',
            f.tituloOriginal !== f.titulo && f.tituloOriginal].filter(Boolean).join(' · ')))))));
      mais.hidden = !r.temMais;
      estado.textContent = lista.children.length ? 'Tap the right movie.' : 'No movies found. Try another title or the original title.';
    } catch (erro) {
      if (erro.name === 'AbortError') return;
      estado.textContent = mensagemDe(erro);
    }
    mais.disabled = false;
  }

  const campoTitulo = el('input', {
    id: 'titulo', type: 'search', value: ultimaBusca, autocomplete: 'off', enterkeyhint: 'search',
    // Espera uma pausa na digitação para não consultar a cada letra.
    oninput: () => { clearTimeout(espera); emAndamento?.abort(); espera = setTimeout(() => buscar(1), 400); },
  });
  if (ultimaBusca) buscar(1);
  return [
    el('h1', {}, 'Add a movie'),
    campo('titulo', 'Movie title', campoTitulo),
    estado, lista, mais,
  ];
}

// ------------------------------------------------- telas: novo e editar

function entradaDeNota(inicial) {
  let nota = inicial;
  const cheias = el('span', { class: 'cheias' }, '★★★★★');
  const rotulo = el('span', { class: 'fraco' });
  const radios = Array.from({ length: 10 }, (_, i) => (i + 1) / 2).map((v) => el('input', {
    type: 'radio', name: 'nota', value: v, checked: v === inicial,
    'aria-label': `${textoNota(v)} out of 5 stars`, onchange: () => mudar(v),
  }));
  const limpar = el('button', {
    type: 'button', onclick: () => { radios.forEach((r) => { r.checked = false; }); mudar(null); },
  }, 'Clear');
  function mudar(valor) {
    nota = valor;
    cheias.style.width = `${(nota ?? 0) * 20}%`;
    rotulo.textContent = nota === null ? 'Not rated' : `${textoNota(nota)} out of 5`;
    limpar.hidden = nota === null;
  }
  mudar(inicial);
  const elemento = el('fieldset', { class: 'campo' }, el('legend', {}, 'Rating'),
    el('div', { class: 'entrada-nota' },
      el('span', { class: 'estrelas' }, '★★★★★', cheias,
        el('span', { class: 'metades' }, radios.map((r) => el('label', {}, r)))),
      rotulo, limpar));
  return { elemento, valor: () => nota };
}

// Guarda o que foi digitado em um filme ainda não salvo, para não se perder
// quando o usuário visita a página de um ator e volta.
let rascunho;

function formulario(filme, { dataVista, onde, nota, comentarios }, aoSalvar) {
  const data = el('input', { id: 'data', type: 'date', value: dataVista, max: hoje() });
  const lugar = el('select', { id: 'onde' }, [['', 'Not specified'], ...Object.entries(LUGARES)]
    .map(([valor, rotulo]) => el('option', { value: valor, selected: valor === (onde ?? '') }, rotulo)));
  const entrada = entradaDeNota(nota);
  const texto = el('textarea', { id: 'comentarios' });
  texto.value = comentarios;
  const salvar = el('button', { class: 'principal' }, 'Save');
  const valores = () => ({
    dataVista: data.value, onde: lugar.value, nota: entrada.valor(), comentarios: texto.value.trim(),
  });
  const form = el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      salvar.disabled = true; // evita gravar duas vezes com toque duplo
      try {
        await aoSalvar(valores());
      } catch (erro) {
        console.error(erro);
        avisar('Could not save. Check the free space on your device.');
        salvar.disabled = false;
      }
    },
  },
  campo('data', 'Date watched (leave empty if you don’t remember)', data),
  campo('onde', 'Where I watched it', lugar),
  entrada.elemento,
  campo('comentarios', 'Comments', texto),
  el('div', { class: 'botoes' }, salvar,
    el('button', { type: 'button', onclick: () => { rascunho = undefined; history.back(); } }, 'Cancel')));
  return { form, valores };
}

function cabecalho(filme) {
  return el('div', { class: 'ficha' }, cartaz(filme),
    el('div', {},
      el('h1', {}, filme.titulo),
      el('p', { class: 'fraco' }, [filme.ano, filme.duracao && tempo(filme.duracao)].filter(Boolean).join(' · ')),
      filme.tituloOriginal !== filme.titulo && el('p', { class: 'fraco' }, filme.tituloOriginal),
      filme.generos.length > 0 && el('p', {}, filme.generos.join(', '))));
}

// Nomes separados por vírgula; cada um leva à página da pessoa. Registros
// antigos podem ainda não ter os códigos: aí o nome fica sem link.
const nomesComLink = (nomes, ids) => (nomes.length ? nomes.flatMap((nome, i) => [
  i > 0 && ', ', ids?.[i] ? el('a', { href: `#/pessoa/${ids[i]}` }, nome) : nome]) : 'Unknown');

const dadosDoFilme = (filme) => el('dl', {},
  el('dt', {}, 'Director'), el('dd', { class: 'nomes' }, nomesComLink(filme.diretores, filme.idsDiretores)),
  el('dt', {}, 'Main cast'), el('dd', { class: 'nomes' }, nomesComLink(filme.elenco, filme.idsElenco)),
  el('dt', {}, 'Overview'), el('dd', {}, filme.sinopse || 'Not available.'));

async function telaNovo(tmdbId) {
  const [filme, registros] = await Promise.all([tmdb.detalhesDoFilme(tmdbId), banco.lerTodos()]);
  const vezes = registros.filter((r) => r.tmdbId === filme.tmdbId)
    .sort((a, b) => b.dataVista.localeCompare(a.dataVista));
  const inicial = rascunho?.tmdbId === filme.tmdbId ? rascunho.valores()
    : { dataVista: hoje(), onde: '', nota: null, comentarios: '' };
  const { form, valores } = formulario(filme, inicial, async (meus) => {
    const registro = { ...filme, ...meus, id: crypto.randomUUID(), alteradoEm: Date.now() };
    await banco.gravar(registro);
    rascunho = undefined;
    ultimaBusca = '';
    avisar('Movie saved.');
    location.replace(`#/filme/${registro.id}`);
  });
  rascunho = { tmdbId: filme.tmdbId, valores };
  return [
    cabecalho(filme),
    vezes.length > 0 && el('p', {}, el('strong', {}, 'You already logged this movie: '),
      vezes.map((r) => dataPorExtenso(r.dataVista)).join('; '), '. Saving adds another entry.'),
    form,
    dadosDoFilme(filme),
  ];
}

const naoEncontrado = () => [
  el('h1', {}, 'Entry not found'),
  el('p', {}, 'It may have been deleted.'),
  el('a', { class: 'botao', href: '#/' }, 'See my movies'),
];

async function telaEditar(id) {
  const r = await banco.ler(id);
  if (!r) return naoEncontrado();
  return [cabecalho(r), formulario(r, r, async (meus) => {
    await banco.gravar({ ...r, ...meus, alteradoEm: Date.now() });
    avisar('Changes saved.');
    history.back();
  }).form];
}

// --------------------------------------------------------------- premiações

const DIA = 24 * 60 * 60 * 1000;

// Busca e grava no registro, relendo-o antes: ele pode ter mudado na espera.
async function atualizarPremios(registro) {
  const premios = await buscarPremios(registro.tmdbId);
  const atual = await banco.ler(registro.id);
  if (atual) await banco.gravar({ ...atual, premios });
  return premios;
}

function listaDePremios({ lista }) {
  if (!lista.length) return [el('p', {}, 'No awards found on Wikidata.')];
  const vitorias = lista.filter((p) => p.venceu).length;
  const outras = lista.length - vitorias;
  const resumo = [
    vitorias && `${vitorias} ${vitorias === 1 ? 'win' : 'wins'}`,
    outras && `${outras} ${vitorias ? 'other ' : ''}${outras === 1 ? 'nomination' : 'nominations'}`,
  ].filter(Boolean).join(' · ');
  return [
    el('p', {}, el('strong', {}, resumo)),
    el('ul', { class: 'linhas' }, lista.map((p) => el('li', {},
      el('span', { class: 'fraco' }, p.ano ?? '–'),
      el('span', {},
        el('strong', {}, p.nome),
        el('span', { class: p.venceu ? 'venceu' : 'fraco' }, p.venceu ? '★ Won' : 'Nominated'),
        p.quem.length > 0 && el('span', { class: 'fraco' }, p.quem.join(', ')))))),
    el('p', { class: 'fraco' }, 'Source: Wikidata. The list may be incomplete.'),
  ];
}

// Mostra o que já está gravado e, se faltar ou tiver mais de 30 dias, atualiza.
function secaoPremios(registro) {
  const corpo = el('div', {}, registro.premios ? listaDePremios(registro.premios)
    : el('p', { class: 'fraco', role: 'status' }, 'Loading awards…'));
  if (!registro.premios || registro.premios.em < Date.now() - 30 * DIA) {
    atualizarPremios(registro).then((premios) => corpo.replaceChildren(...listaDePremios(premios)), (erro) => {
      console.error(erro);
      if (!registro.premios) corpo.replaceChildren(el('p', { class: 'fraco' }, 'Could not load awards. Open this page again when you are online.'));
    });
  }
  return el('section', {}, el('h2', {}, 'Awards'), corpo);
}

// Ao abrir o app, completa os registros que ainda não têm premiações.
async function completarPremios() {
  if (!navigator.onLine) return;
  const faltam = (await banco.lerTodos()).filter((r) => !r.premios || r.premios.em < Date.now() - 150 * DIA);
  for (const r of faltam) await atualizarPremios(r); // um erro interrompe; continua na próxima abertura
}

// ------------------------------------------------------------- tela: pessoa

function idade(nascimento, ate) {
  const [a, b] = [nascimento, ate].map((d) => d.split('-').map(Number));
  return b[0] - a[0] - (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2]) ? 1 : 0);
}

// Lista de filmes da carreira. Mostra 20 e, se houver mais, um botão para o resto.
function carreira(filmes, registros) {
  const vistos = new Map(registros.map((r) => [r.tmdbId, r.id]));
  const linha = (f) => el('li', {},
    el('span', { class: 'fraco' }, f.ano ?? '–'),
    el('span', {},
      el('a', { href: vistos.has(f.tmdbId) ? `#/filme/${vistos.get(f.tmdbId)}` : `#/novo/${f.tmdbId}` }, f.titulo),
      el('span', { class: 'fraco' }, f.papeis.join(', ')),
      vistos.has(f.tmdbId) && el('span', { class: 'visto' }, '✓ In my movies')));
  const lista = el('ul', { class: 'linhas' }, filmes.slice(0, 20).map(linha));
  const resto = filmes.slice(20);
  const mais = resto.length > 0 && el('button', {
    type: 'button', onclick: () => { lista.append(...resto.map(linha)); mais.remove(); },
  }, `Show all ${numero(filmes.length)}`);
  return [lista, mais];
}

async function telaPessoa(id) {
  const [p, registros] = await Promise.all([tmdb.detalhesDaPessoa(id), banco.lerTodos()]);
  const premios = el('div', {}, el('p', { class: 'fraco', role: 'status' }, 'Loading awards…'));
  buscarPremiosDaPessoa(id).then((r) => premios.replaceChildren(...listaDePremios(r)), (erro) => {
    console.error(erro);
    premios.replaceChildren(el('p', { class: 'fraco' }, 'Could not load awards. Try again later.'));
  });
  const nasceu = p.nascimento && dataPorExtenso(p.nascimento) + (p.morte ? '' : ` (age ${idade(p.nascimento, hoje())})`);
  const morreu = p.morte && dataPorExtenso(p.morte) + (p.nascimento ? ` (age ${idade(p.nascimento, p.morte)})` : '');
  const meus = new Set(registros.filter((r) => p.filmes.some((f) => f.tmdbId === r.tmdbId)).map((r) => r.tmdbId)).size;
  return [
    el('div', { class: 'ficha' }, cartaz({ cartaz: p.foto }, 'w185', 'No photo'),
      el('div', {},
        el('h1', {}, p.nome),
        p.area && el('p', { class: 'fraco' }, p.area),
        el('dl', {},
          nasceu && [el('dt', {}, 'Born'), el('dd', {}, nasceu)],
          morreu && [el('dt', {}, 'Died'), el('dd', {}, morreu)],
          p.local && [el('dt', {}, 'Birthplace'), el('dd', {}, p.local)]))),
    el('h2', {}, 'Biography'),
    el('p', { class: 'comentario' }, p.biografia || 'Not available.'),
    el('h2', {}, 'Awards'), premios,
    el('h2', {}, 'Movie career'),
    p.filmes.length ? [
      el('p', {}, el('strong', {}, `${numero(p.filmes.length)} ${p.filmes.length === 1 ? 'movie' : 'movies'}`),
        meus > 0 && ` · ${numero(meus)} in my movies`),
      carreira(p.filmes, registros)] : el('p', {}, 'No movies found.'),
  ];
}

// -------------------------------------------------------------- tela: ficha

async function telaFilme(id) {
  const r = await banco.ler(id);
  if (!r) return naoEncontrado();
  return [
    cabecalho(r),
    el('dl', {},
      el('dt', {}, 'Watched on'), el('dd', {}, dataPorExtenso(r.dataVista)),
      r.onde && [el('dt', {}, 'Where'), el('dd', {}, LUGARES[r.onde])],
      el('dt', {}, 'My rating'), el('dd', {}, r.nota === null ? 'Not rated' : [estrelas(r.nota), ` ${textoNota(r.nota)}`]),
      r.comentarios && [el('dt', {}, 'My comments'), el('dd', { class: 'comentario' }, r.comentarios)]),
    el('div', { class: 'botoes' },
      el('a', { class: 'botao', href: `#/editar/${r.id}` }, 'Edit'),
      el('a', { class: 'botao', href: `#/novo/${r.tmdbId}` }, 'Watched again'),
      el('button', {
        type: 'button', class: 'perigo',
        onclick: async () => {
          if (!confirm(`Delete the entry for "${r.titulo}"? This cannot be undone.`)) return;
          try {
            await banco.excluir(r.id);
            avisar('Entry deleted.');
            location.replace('#/');
          } catch (erro) { console.error(erro); avisar('Could not delete.'); }
        },
      }, 'Delete')),
    dadosDoFilme(r),
    secaoPremios(r),
  ];
}

// ------------------------------------------------------- tela: estatísticas

// As barras são uma tabela de verdade: rótulo, barra e número lado a lado.
function grafico(titulo, linhas) {
  if (!linhas.length) return [];
  const maior = Math.max(...linhas.map(([, total]) => total));
  return [el('h2', {}, titulo), el('table', { class: 'barras', 'aria-label': titulo }, el('tbody', {},
    linhas.map(([rotulo, total]) => {
      const barra = el('i', { 'aria-hidden': 'true' });
      barra.style.width = `${(total / maior) * 100}%`;
      return el('tr', {}, el('th', { scope: 'row' }, rotulo),
        el('td', {}, el('div', { class: 'barra' }, barra, numero(total))));
    })))];
}

async function telaEstatisticas() {
  const registros = await banco.lerTodos();
  const titulo = el('h1', {}, 'Stats');
  if (!registros.length) return [titulo, el('p', {}, 'Your numbers show up here after you log your first movie.')];
  const e = calcular(registros);
  const bloco = (rotulo, valor) => el('div', {}, el('dt', {}, rotulo), el('dd', {}, valor));
  return [
    titulo,
    el('dl', { class: 'numeros' },
      bloco('Times watched', numero(e.sessoes)),
      bloco('Different movies', numero(e.filmes)),
      bloco('Total time', e.minutos < 60 ? `${e.minutos} min` : `${numero(Math.round(e.minutos / 60))} h`),
      bloco('Average rating', e.media === null ? '–' : numero(e.media, 1))),
    ...grafico('By year watched', e.porAno),
    ...grafico('Cinema or streaming', e.porLugar.map(([lugar, total]) => [LUGARES[lugar] ?? 'Not specified', total])),
    ...grafico('Most watched genres', e.porGenero),
    ...grafico('Most watched directors', e.porDiretor),
  ];
}

// ------------------------------------------------------------ tela: ajustes

let pedidoInstalar; // o Chrome entrega este evento quando o app é instalável
addEventListener('beforeinstallprompt', (evento) => { evento.preventDefault(); pedidoInstalar = evento; });
addEventListener('appinstalled', () => { pedidoInstalar = undefined; });

async function exportar() {
  const registros = await banco.lerTodos();
  const url = URL.createObjectURL(new Blob([montarBackup(registros)], { type: 'application/json' }));
  el('a', { href: url, download: `my-movies-${hoje()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  avisar(`Backup created. Entries: ${numero(registros.length)}.`);
}

async function importar(arquivo) {
  const { novos, atualizados } = compararBackup(lerBackup(await arquivo.text()), await banco.lerTodos());
  if (!novos.length && !atualizados.length) return avisar('Nothing to import: this device already has everything in the backup.');
  if (!confirm(`Import this backup? New entries: ${novos.length}. Updated entries: ${atualizados.length}. Nothing will be deleted.`)) return;
  await banco.gravarVarios([...novos, ...atualizados]);
  avisar('Backup imported.');
  localStorage.removeItem(MARCA_DADOS); // o backup pode ser antigo
  renovarDadosAntigos().then(completarPremios).catch(console.error);
}

async function telaConfig() {
  const estadoChave = el('p', { role: 'status' });
  const campoChave = el('input', {
    id: 'chave', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const apagar = el('button', {
    type: 'button', onclick: () => { banco.apagarChave(); mostrarEstado(); avisar('Key deleted from this device.'); },
  }, 'Delete key');
  function mostrarEstado() {
    const chave = banco.lerChave();
    estadoChave.className = '';
    estadoChave.textContent = chave ? 'A key is saved on this device.' : 'No key saved.';
    apagar.hidden = !chave;
  }
  mostrarEstado();

  const salvar = el('button', { class: 'principal' }, 'Test and save');
  const formChave = el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      const chave = campoChave.value.trim();
      if (!chave) { campoChave.focus(); return; }
      salvar.disabled = true;
      estadoChave.className = '';
      estadoChave.textContent = 'Testing…';
      try {
        await tmdb.testarChave(chave);
        banco.gravarChave(chave);
        campoChave.value = '';
        mostrarEstado();
        avisar('Key accepted and saved.');
      } catch (erro) {
        estadoChave.className = 'erro';
        estadoChave.textContent = `${mensagemDe(erro)} The key you entered was not saved.`;
      }
      salvar.disabled = false;
    },
  },
  campo('chave', 'TMDB key', campoChave),
  el('div', { class: 'botoes' }, salvar, apagar));

  const erroArquivo = el('p', { class: 'erro', role: 'alert' });
  const arquivo = el('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      erroArquivo.textContent = '';
      try { await importar(arquivo.files[0]); } catch (erro) { erroArquivo.textContent = erro.message; }
      arquivo.value = ''; // permite escolher o mesmo arquivo outra vez
    },
  });

  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const instalar = el('button', {
    type: 'button', hidden: !pedidoInstalar,
    onclick: () => { pedidoInstalar?.prompt(); pedidoInstalar = undefined; instalar.hidden = true; },
  }, 'Install app');

  const externo = (href, texto) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, texto);
  return [
    el('h1', {}, 'Settings'),
    el('h2', {}, 'TMDB key'),
    el('p', { class: 'fraco' }, 'It’s free. Create a TMDB account and copy the key from ',
      externo('https://www.themoviedb.org/settings/api', 'Settings → API'),
      '. It stays on this device, is sent only to TMDB and is never included in backups.'),
    estadoChave, formChave,

    el('h2', {}, 'Backup'),
    el('p', { class: 'fraco' }, 'Your movies exist only in this browser. Export them now and then and keep the file somewhere else.'),
    el('div', { class: 'botoes' },
      el('button', { type: 'button', onclick: () => exportar().catch((e) => { console.error(e); avisar('Could not export.'); }) }, 'Export backup'),
      el('button', { type: 'button', onclick: () => arquivo.click() }, 'Import backup')),
    arquivo, erroArquivo,

    !instalado && [
      el('h2', {}, 'Install on your phone'),
      el('p', { class: 'fraco' }, 'Android: Chrome menu → Add to Home screen. iPhone: in Safari, Share → Add to Home Screen. ',
        'On iPhone, install before logging movies: the installed app can’t see what was saved in Safari.'),
      instalar],

    el('section', { class: 'tmdb' },
      el('h2', {}, 'Credits'),
      el('img', { src: 'icones/tmdb.svg', alt: 'The Movie Database (TMDB)' }),
      el('p', {}, 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.'),
      el('p', { class: 'fraco' }, 'Movie data and posters: ',
        externo('https://www.themoviedb.org/', 'themoviedb.org'), '. Awards: ', externo('https://www.wikidata.org/', 'Wikidata'), '.')),
  ].flat();
}

// ---------------------------------------------------------------- navegação

const mensagemDe = (erro) => {
  if (erro instanceof tmdb.ErroTmdb) return erro.message;
  console.error(erro);
  return 'Something went wrong. Please try again.';
};

// Tabela de rotas: o trecho do endereço depois do "#/" escolhe a tela.
const ROTAS = {
  '': [telaLista, 'lista'],
  adicionar: [telaAdicionar, 'adicionar'],
  novo: [telaNovo, 'adicionar'],
  filme: [telaFilme, 'lista'],
  editar: [telaEditar, 'lista'],
  pessoa: [telaPessoa, 'lista'],
  estatisticas: [telaEstatisticas, 'estatisticas'],
  config: [telaConfig, 'config'],
};

let vez = 0;
const rolagens = new Map(); // posição de cada tela, para voltar ao mesmo ponto
let enderecoAtual;

async function navegar() {
  const minhaVez = ++vez;
  if (enderecoAtual !== undefined) rolagens.set(enderecoAtual, scrollY);
  const endereco = location.hash;
  const [nome, parametro] = endereco.replace(/^#\/?/, '').split('/');
  const [montar, aba] = Object.hasOwn(ROTAS, nome) ? ROTAS[nome] : ROTAS[''];
  for (const a of document.querySelectorAll('nav a')) {
    if (a.dataset.aba === aba) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (nome === 'novo' || nome === 'pessoa') tela.replaceChildren(el('p', { role: 'status' }, 'Loading…'));

  let conteudo;
  try {
    conteudo = await montar(parametro);
  } catch (erro) {
    conteudo = [el('h1', {}, 'That didn’t work'), el('p', {}, mensagemDe(erro)),
      el('div', { class: 'botoes' },
        el('button', { type: 'button', class: 'principal', onclick: navegar }, 'Try again'),
        el('a', { class: 'botao', href: '#/' }, 'See my movies'))];
  }
  if (minhaVez !== vez) return; // o usuário já foi para outra tela
  enderecoAtual = endereco;
  tela.replaceChildren(...conteudo.flat(Infinity).filter(Boolean));
  document.title = nome ? `${tela.querySelector('h1').textContent} · My Movies` : 'My Movies';
  // Ao voltar para uma tela já visitada, retoma a posição em que ela estava.
  const voltando = history.state?.visitada;
  if (!voltando) history.replaceState({ visitada: true }, '');
  scrollTo(0, nome === '' || voltando ? rolagens.get(endereco) ?? 0 : 0);
  if (nome === 'adicionar') document.getElementById('titulo')?.focus();
  else tela.focus({ preventScroll: true });
}

// Os termos do TMDB não permitem guardar dados deles por mais de 6 meses. Ao
// abrir, o app renova o que tem mais de 5, sem tocar na data, nota e comentários.
// Sem a marca abaixo, renova todos: há registros antigos, com dados em português
// ou sem os códigos das pessoas. A marca é gravada no fim e retirada ao importar
// um backup. Se os dados do TMDB mudarem de novo, basta trocar o número.
const MARCA_DADOS = 'meus-filmes:dados-v3';

async function renovarDadosAntigos() {
  if (!banco.lerChave() || !navigator.onLine) return;
  const renovarTodos = !localStorage.getItem(MARCA_DADOS);
  const limite = Date.now() - 150 * DIA;
  const antigos = (await banco.lerTodos()).filter((r) => renovarTodos || r.tmdbEm < limite);
  for (const { id, tmdbId, cartaz: cartazAntigo } of antigos) {
    let filme;
    try {
      filme = await tmdb.detalhesDoFilme(tmdbId);
    } catch (erro) {
      if (erro.status === 404) continue; // saiu do catálogo; segue para o próximo
      return; // sem internet ou chave recusada: tenta na próxima abertura
    }
    const atual = await banco.ler(id); // pode ter sido editado ou excluído nesse meio-tempo
    if (atual) await banco.gravar({ ...atual, ...filme });
    if (cartazAntigo) await apagarCartazGuardado(cartazAntigo);
  }
  localStorage.setItem(MARCA_DADOS, 'sim');
  if (renovarTodos && antigos.length) avisar('Movie data updated.');
}

async function apagarCartazGuardado(caminho) {
  for (const nome of await caches.keys()) {
    if (nome.startsWith('meus-filmes-cartazes')) await (await caches.open(nome)).delete(tmdb.enderecoCartaz(caminho, 'w342'));
  }
}

history.scrollRestoration = 'manual';
addEventListener('hashchange', navegar);
navegar();

navigator.serviceWorker?.register('sw.js').catch(console.error);
renovarDadosAntigos().then(completarPremios).catch(console.error);
