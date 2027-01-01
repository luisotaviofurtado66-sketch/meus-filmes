// APP: programa principal. Desenha as telas e reage aos toques do usuário.
import * as banco from './banco.js';
import * as tmdb from './tmdb.js';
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
  n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const textoNota = (n) => n.toLocaleString('pt-BR');
const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : 'Sem data');
const tempo = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim());
const semAcento = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function hoje() { // data local; toISOString daria a data de Greenwich
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function cartaz(filme, tamanho = 'w342') {
  const moldura = el('div', { class: 'cartaz' });
  const semImagem = () => moldura.replaceChildren('Sem cartaz');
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
  return el('span', { class: 'estrelas', role: 'img', 'aria-label': `Nota ${textoNota(nota ?? 0)} de 5` }, '★★★★★', cheias);
}

const campo = (id, rotulo, controle) => el('div', { class: 'campo' }, el('label', { for: id }, rotulo), controle);

// -------------------------------------------------------------- tela: lista

// Os filtros ficam na memória para continuarem valendo ao voltar da ficha.
const filtros = { texto: '', genero: '', ano: '', nota: '', ordem: 'data' };

const ORDENS = {
  data: ['Vistos por último', (a, b) => b.dataVista.localeCompare(a.dataVista) || b.alteradoEm - a.alteradoEm],
  nota: ['Maior nota', (a, b) => (b.nota ?? 0) - (a.nota ?? 0)],
  titulo: ['Título', (a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')],
  lancamento: ['Lançamento', (a, b) => (b.ano ?? 0) - (a.ano ?? 0)],
};

function filtrar(registros) {
  const palavras = semAcento(filtros.texto).split(/\s+/).filter(Boolean);
  return registros.filter((r) => {
    const tudo = semAcento([r.titulo, r.tituloOriginal, ...r.diretores, ...r.elenco, r.comentarios].join(' '));
    return palavras.every((p) => tudo.includes(p))
      && (!filtros.genero || r.generos.includes(filtros.genero))
      && (!filtros.ano || r.dataVista.startsWith(filtros.ano))
      && (!filtros.nota || (r.nota ?? 0) >= Number(filtros.nota));
  }).sort(ORDENS[filtros.ordem][1]);
}

async function telaLista() {
  const registros = await banco.lerTodos();
  if (!registros.length) {
    return [
      el('h1', {}, 'Meus Filmes'),
      el('p', {}, 'Seu diário ainda está vazio.'),
      banco.lerChave()
        ? el('a', { class: 'botao principal', href: '#/adicionar' }, 'Adicionar o primeiro filme')
        : [el('p', {}, 'Para buscar filmes, cadastre primeiro sua chave gratuita do TMDB.'),
          el('a', { class: 'botao principal', href: '#/config' }, 'Cadastrar a chave')],
    ].flat();
  }

  const generos = [...new Set(registros.flatMap((r) => r.generos))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const anos = [...new Set(registros.map((r) => r.dataVista.slice(0, 4)).filter(Boolean))].sort().reverse();
  // Um filtro pode apontar para algo que foi excluído.
  if (!generos.includes(filtros.genero)) filtros.genero = '';
  if (!anos.includes(filtros.ano)) filtros.ano = '';

  const contagem = el('p', { class: 'fraco', role: 'status' });
  const grade = el('ul', { class: 'grade' });

  function desenhar() {
    const achados = filtrar(registros);
    contagem.textContent = !achados.length ? 'Nenhum registro com esses filtros.'
      : achados.length === registros.length ? `${numero(registros.length)} ${registros.length === 1 ? 'registro' : 'registros'}`
        : `${numero(achados.length)} de ${numero(registros.length)} registros`;
    grade.replaceChildren(...achados.map((r) => el('li', {},
      el('a', { href: `#/filme/${r.id}` },
        cartaz(r),
        el('strong', {}, r.titulo),
        r.nota !== null && estrelas(r.nota),
        el('span', { class: 'fraco' }, dataBr(r.dataVista))))));
  }

  const seletor = (nome, rotulo, opcoes) => {
    const s = el('select', { onchange: () => { filtros[nome] = s.value; desenhar(); } },
      opcoes.map(([valor, texto]) => el('option', { value: valor, selected: valor === filtros[nome] }, texto)));
    return el('label', {}, rotulo, s);
  };
  const busca = el('input', {
    type: 'search', value: filtros.texto, placeholder: 'Título, diretor, elenco ou comentário',
    'aria-label': 'Buscar nos meus filmes', oninput: () => { filtros.texto = busca.value; desenhar(); },
  });

  desenhar();
  return [
    el('h1', {}, 'Meus Filmes'),
    busca,
    el('div', { class: 'filtros' },
      seletor('genero', 'Gênero', [['', 'Todos'], ...generos.map((g) => [g, g])]),
      seletor('ano', 'Visto em', [['', 'Qualquer ano'], ...anos.map((a) => [a, a])]),
      seletor('nota', 'Nota', [['', 'Qualquer'], ['5', '5'], ['4', '4 ou mais'], ['3', '3 ou mais'], ['2', '2 ou mais']]),
      seletor('ordem', 'Ordem', Object.entries(ORDENS).map(([valor, [texto]]) => [valor, texto]))),
    contagem,
    grade,
  ];
}

// ---------------------------------------------------------- tela: adicionar

let ultimaBusca = ''; // para voltar aos resultados sem digitar de novo

async function telaAdicionar() {
  if (!banco.lerChave()) {
    return [
      el('h1', {}, 'Adicionar filme'),
      el('p', {}, 'A busca usa o catálogo do TMDB e precisa da sua chave gratuita, cadastrada uma única vez.'),
      el('a', { class: 'botao principal', href: '#/config' }, 'Cadastrar a chave'),
    ];
  }

  const estado = el('p', { class: 'fraco', role: 'status' });
  const lista = el('ul', { class: 'resultados' });
  const mais = el('button', { type: 'button', hidden: true, onclick: () => buscar(pagina + 1) }, 'Mostrar mais');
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
    estado.textContent = 'Buscando…';
    mais.disabled = true;
    try {
      const r = await tmdb.buscarFilmes(titulo, novaPagina, controle.signal);
      pagina = novaPagina;
      lista.append(...r.filmes.map((f) => el('li', {}, el('a', { href: `#/novo/${f.tmdbId}` },
        cartaz(f, 'w92'),
        el('span', {},
          el('strong', {}, f.titulo),
          el('span', { class: 'fraco' }, [f.ano ?? 'Ano não informado',
            f.tituloOriginal !== f.titulo && f.tituloOriginal].filter(Boolean).join(' · ')))))));
      mais.hidden = !r.temMais;
      estado.textContent = lista.children.length ? 'Toque no filme certo.' : 'Nenhum filme encontrado. Tente outro título ou o título original.';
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
    el('h1', {}, 'Adicionar filme'),
    campo('titulo', 'Título do filme', campoTitulo),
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
    'aria-label': `${textoNota(v)} de 5 estrelas`, onchange: () => mudar(v),
  }));
  const limpar = el('button', {
    type: 'button', onclick: () => { radios.forEach((r) => { r.checked = false; }); mudar(null); },
  }, 'Limpar');
  function mudar(valor) {
    nota = valor;
    cheias.style.width = `${(nota ?? 0) * 20}%`;
    rotulo.textContent = nota === null ? 'Sem nota' : `${textoNota(nota)} de 5`;
    limpar.hidden = nota === null;
  }
  mudar(inicial);
  const elemento = el('fieldset', { class: 'campo' }, el('legend', {}, 'Nota'),
    el('div', { class: 'entrada-nota' },
      el('span', { class: 'estrelas' }, '★★★★★', cheias,
        el('span', { class: 'metades' }, radios.map((r) => el('label', {}, r)))),
      rotulo, limpar));
  return { elemento, valor: () => nota };
}

function formulario(filme, { dataVista, nota, comentarios }, aoSalvar) {
  const data = el('input', { id: 'data', type: 'date', value: dataVista, max: hoje() });
  const entrada = entradaDeNota(nota);
  const texto = el('textarea', { id: 'comentarios' });
  texto.value = comentarios;
  const salvar = el('button', { class: 'principal' }, 'Salvar');
  return el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      salvar.disabled = true; // evita gravar duas vezes com toque duplo
      try {
        await aoSalvar({ dataVista: data.value, nota: entrada.valor(), comentarios: texto.value.trim() });
      } catch (erro) {
        console.error(erro);
        avisar('Não consegui salvar. Verifique o espaço livre no aparelho.');
        salvar.disabled = false;
      }
    },
  },
  campo('data', 'Quando vi (deixe vazio se não lembra)', data),
  entrada.elemento,
  campo('comentarios', 'Comentários', texto),
  el('div', { class: 'botoes' }, salvar,
    el('button', { type: 'button', onclick: () => history.back() }, 'Cancelar')));
}

function cabecalho(filme) {
  return el('div', { class: 'ficha' }, cartaz(filme),
    el('div', {},
      el('h1', {}, filme.titulo),
      el('p', { class: 'fraco' }, [filme.ano, filme.duracao && tempo(filme.duracao)].filter(Boolean).join(' · ')),
      filme.tituloOriginal !== filme.titulo && el('p', { class: 'fraco' }, filme.tituloOriginal),
      filme.generos.length > 0 && el('p', {}, filme.generos.join(', '))));
}

const dadosDoFilme = (filme) => el('dl', {},
  el('dt', {}, 'Direção'), el('dd', {}, filme.diretores.join(', ') || 'Não informada'),
  el('dt', {}, 'Elenco principal'), el('dd', {}, filme.elenco.join(', ') || 'Não informado'),
  el('dt', {}, 'Sinopse'), el('dd', {}, filme.sinopse || 'Não disponível.'));

async function telaNovo(tmdbId) {
  const [filme, registros] = await Promise.all([tmdb.detalhesDoFilme(tmdbId), banco.lerTodos()]);
  const vezes = registros.filter((r) => r.tmdbId === filme.tmdbId)
    .sort((a, b) => b.dataVista.localeCompare(a.dataVista));
  return [
    cabecalho(filme),
    vezes.length > 0 && el('p', {}, el('strong', {}, 'Você já registrou este filme: '),
      vezes.map((r) => dataBr(r.dataVista)).join(', '), '. Salvar cria mais um registro.'),
    formulario(filme, { dataVista: hoje(), nota: null, comentarios: '' }, async (meus) => {
      const registro = { ...filme, ...meus, id: crypto.randomUUID(), alteradoEm: Date.now() };
      await banco.gravar(registro);
      ultimaBusca = '';
      avisar('Filme salvo.');
      location.replace(`#/filme/${registro.id}`);
    }),
    dadosDoFilme(filme),
  ];
}

const naoEncontrado = () => [
  el('h1', {}, 'Registro não encontrado'),
  el('p', {}, 'Ele pode ter sido excluído.'),
  el('a', { class: 'botao', href: '#/' }, 'Ver meus filmes'),
];

async function telaEditar(id) {
  const r = await banco.ler(id);
  if (!r) return naoEncontrado();
  return [cabecalho(r), formulario(r, r, async (meus) => {
    await banco.gravar({ ...r, ...meus, alteradoEm: Date.now() });
    avisar('Alterações salvas.');
    history.back();
  })];
}

// -------------------------------------------------------------- tela: ficha

async function telaFilme(id) {
  const r = await banco.ler(id);
  if (!r) return naoEncontrado();
  return [
    cabecalho(r),
    el('dl', {},
      el('dt', {}, 'Visto em'), el('dd', {}, dataBr(r.dataVista)),
      el('dt', {}, 'Minha nota'), el('dd', {}, r.nota === null ? 'Sem nota' : [estrelas(r.nota), ` ${textoNota(r.nota)}`]),
      r.comentarios && [el('dt', {}, 'Meus comentários'), el('dd', { class: 'comentario' }, r.comentarios)]),
    el('div', { class: 'botoes' },
      el('a', { class: 'botao', href: `#/editar/${r.id}` }, 'Editar'),
      el('a', { class: 'botao', href: `#/novo/${r.tmdbId}` }, 'Vi de novo'),
      el('button', {
        type: 'button', class: 'perigo',
        onclick: async () => {
          if (!confirm(`Excluir o registro de "${r.titulo}"? Não há como desfazer.`)) return;
          try {
            await banco.excluir(r.id);
            avisar('Registro excluído.');
            location.replace('#/');
          } catch (erro) { console.error(erro); avisar('Não consegui excluir.'); }
        },
      }, 'Excluir')),
    dadosDoFilme(r),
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
  const titulo = el('h1', {}, 'Estatísticas');
  if (!registros.length) return [titulo, el('p', {}, 'Os números aparecem aqui depois do primeiro filme registrado.')];
  const e = calcular(registros);
  const bloco = (rotulo, valor) => el('div', {}, el('dt', {}, rotulo), el('dd', {}, valor));
  return [
    titulo,
    el('dl', { class: 'numeros' },
      bloco('Vezes que assisti', numero(e.sessoes)),
      bloco('Filmes diferentes', numero(e.filmes)),
      bloco('Tempo total', e.minutos < 60 ? `${e.minutos} min` : `${numero(Math.round(e.minutos / 60))} h`),
      bloco('Nota média', e.media === null ? '–' : numero(e.media, 1))),
    ...grafico('Por ano em que vi', e.porAno),
    ...grafico('Gêneros mais vistos', e.porGenero),
    ...grafico('Diretores mais vistos', e.porDiretor),
  ];
}

// ------------------------------------------------------------ tela: ajustes

let pedidoInstalar; // o Chrome entrega este evento quando o app é instalável
addEventListener('beforeinstallprompt', (evento) => { evento.preventDefault(); pedidoInstalar = evento; });
addEventListener('appinstalled', () => { pedidoInstalar = undefined; });

async function exportar() {
  const registros = await banco.lerTodos();
  const url = URL.createObjectURL(new Blob([montarBackup(registros)], { type: 'application/json' }));
  el('a', { href: url, download: `meus-filmes-${hoje()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  avisar(`Backup gerado com ${numero(registros.length)} registro(s).`);
}

async function importar(arquivo) {
  const { novos, atualizados } = compararBackup(lerBackup(await arquivo.text()), await banco.lerTodos());
  if (!novos.length && !atualizados.length) return avisar('Nada a importar: o aparelho já tem tudo deste backup.');
  if (!confirm(`Importar ${novos.length} registro(s) novo(s) e atualizar ${atualizados.length}? Nada será apagado.`)) return;
  await banco.gravarVarios([...novos, ...atualizados]);
  avisar('Backup importado.');
  localStorage.removeItem(MARCA_INGLES); // o backup pode trazer dados em português
  renovarDadosAntigos().catch(console.error);
}

async function telaConfig() {
  const estadoChave = el('p', { role: 'status' });
  const campoChave = el('input', {
    id: 'chave', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const apagar = el('button', {
    type: 'button', onclick: () => { banco.apagarChave(); mostrarEstado(); avisar('Chave apagada deste aparelho.'); },
  }, 'Apagar chave');
  function mostrarEstado() {
    const chave = banco.lerChave();
    estadoChave.className = '';
    estadoChave.textContent = chave ? 'Há uma chave salva neste aparelho.' : 'Nenhuma chave salva.';
    apagar.hidden = !chave;
  }
  mostrarEstado();

  const salvar = el('button', { class: 'principal' }, 'Testar e salvar');
  const formChave = el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      const chave = campoChave.value.trim();
      if (!chave) { campoChave.focus(); return; }
      salvar.disabled = true;
      estadoChave.className = '';
      estadoChave.textContent = 'Testando…';
      try {
        await tmdb.testarChave(chave);
        banco.gravarChave(chave);
        campoChave.value = '';
        mostrarEstado();
        avisar('Chave aceita e salva.');
      } catch (erro) {
        estadoChave.className = 'erro';
        estadoChave.textContent = `${mensagemDe(erro)} A chave digitada não foi salva.`;
      }
      salvar.disabled = false;
    },
  },
  campo('chave', 'Chave do TMDB', campoChave),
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
  }, 'Instalar app');

  const externo = (href, texto) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, texto);
  return [
    el('h1', {}, 'Ajustes'),
    el('h2', {}, 'Chave do TMDB'),
    el('p', { class: 'fraco' }, 'É gratuita. Crie uma conta no TMDB e copie a chave em ',
      externo('https://www.themoviedb.org/settings/api', 'Configurações → API'),
      '. Ela fica só neste aparelho, é enviada apenas ao TMDB e nunca entra no backup.'),
    estadoChave, formChave,

    el('h2', {}, 'Backup'),
    el('p', { class: 'fraco' }, 'Seus filmes existem só neste navegador. Exporte de vez em quando e guarde o arquivo em outro lugar.'),
    el('div', { class: 'botoes' },
      el('button', { type: 'button', onclick: () => exportar().catch((e) => { console.error(e); avisar('Não consegui exportar.'); }) }, 'Exportar backup'),
      el('button', { type: 'button', onclick: () => arquivo.click() }, 'Importar backup')),
    arquivo, erroArquivo,

    !instalado && [
      el('h2', {}, 'Instalar no celular'),
      el('p', { class: 'fraco' }, 'Android: menu do Chrome → Adicionar à tela inicial. iPhone: no Safari, Compartilhar → Adicionar à Tela de Início. ',
        'No iPhone, instale antes de registrar filmes: o app instalado não enxerga o que foi salvo no Safari.'),
      instalar],

    el('section', { class: 'tmdb' },
      el('h2', {}, 'Créditos'),
      el('img', { src: 'icones/tmdb.svg', alt: 'The Movie Database (TMDB)' }),
      el('p', { lang: 'en' }, 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.'),
      el('p', { class: 'fraco' }, 'Este aplicativo usa o TMDB e suas APIs, mas não é endossado, certificado nem aprovado de outra forma pelo TMDB. Dados e cartazes: ',
        externo('https://www.themoviedb.org/', 'themoviedb.org'), '.')),
  ].flat();
}

// ---------------------------------------------------------------- navegação

const mensagemDe = (erro) => {
  if (erro instanceof tmdb.ErroTmdb) return erro.message;
  console.error(erro);
  return 'Algo deu errado. Tente de novo.';
};

// Tabela de rotas: o trecho do endereço depois do "#/" escolhe a tela.
const ROTAS = {
  '': [telaLista, 'lista'],
  adicionar: [telaAdicionar, 'adicionar'],
  novo: [telaNovo, 'adicionar'],
  filme: [telaFilme, 'lista'],
  editar: [telaEditar, 'lista'],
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
  if (nome === 'novo') tela.replaceChildren(el('p', { role: 'status' }, 'Carregando…'));

  let conteudo;
  try {
    conteudo = await montar(parametro);
  } catch (erro) {
    conteudo = [el('h1', {}, 'Não deu certo'), el('p', {}, mensagemDe(erro)),
      el('div', { class: 'botoes' },
        el('button', { type: 'button', class: 'principal', onclick: navegar }, 'Tentar de novo'),
        el('a', { class: 'botao', href: '#/' }, 'Ver meus filmes'))];
  }
  if (minhaVez !== vez) return; // o usuário já foi para outra tela
  enderecoAtual = endereco;
  tela.replaceChildren(...conteudo.flat(Infinity).filter(Boolean));
  document.title = nome ? `${tela.querySelector('h1').textContent} · Meus Filmes` : 'Meus Filmes';
  scrollTo(0, nome === '' ? rolagens.get(endereco) ?? 0 : 0);
  if (nome === 'adicionar') document.getElementById('titulo')?.focus();
  else tela.focus({ preventScroll: true });
}

// Os termos do TMDB não permitem guardar dados deles por mais de 6 meses. Ao
// abrir, o app renova o que tem mais de 5, sem tocar na data, nota e comentários.
// Sem a marca abaixo, renova todos: há registros de quando os dados vinham em
// português. A marca é gravada no fim e retirada ao importar um backup.
const MARCA_INGLES = 'meus-filmes:dados-em-ingles';

async function renovarDadosAntigos() {
  if (!banco.lerChave() || !navigator.onLine) return;
  const renovarTodos = !localStorage.getItem(MARCA_INGLES);
  const limite = Date.now() - 150 * 24 * 60 * 60 * 1000;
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
  localStorage.setItem(MARCA_INGLES, 'sim');
  if (renovarTodos && antigos.length) avisar('Dados dos filmes atualizados para o inglês.');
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
renovarDadosAntigos().catch(console.error);
