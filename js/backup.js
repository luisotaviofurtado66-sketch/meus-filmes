// BACKUP: exportar, validar e importar.
// O arquivo é montado campo a campo, a partir da lista abaixo. O que não está
// na lista não entra nem sai; a chave do TMDB, portanto, nunca vai junto.

const FORMATO = 'meus-filmes';
const VERSAO = 1;

const texto = (v) => typeof v === 'string';
const listaDeTextos = (v) => Array.isArray(v) && v.every(texto);
const inteiroOuNulo = (v) => v === null || (Number.isInteger(v) && v > 0);
const dataValida = (v) => {
  if (!texto(v) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().startsWith(v);
};

const idsValidos = (v) => v == null || (Array.isArray(v) && v.every((n) => Number.isInteger(n) && n > 0));
const premiosValidos = (p) => Number.isInteger(p.em) && Array.isArray(p.lista) && p.lista.every((i) =>
  i && texto(i.nome) && inteiroOuNulo(i.ano) && typeof i.venceu === 'boolean' && listaDeTextos(i.quem));

// Leiaute do registro: nome do campo e a regra que ele precisa cumprir.
const CAMPOS = {
  id: (v) => texto(v) && /^[\w-]{1,64}$/.test(v),
  tmdbId: (v) => Number.isInteger(v) && v > 0,
  titulo: (v) => texto(v) && v !== '',
  tituloOriginal: texto,
  ano: inteiroOuNulo,
  diretores: listaDeTextos,
  idsDiretores: idsValidos, // ausentes em backups antigos
  elenco: listaDeTextos,
  idsElenco: idsValidos,
  duracao: inteiroOuNulo,
  generos: listaDeTextos,
  sinopse: texto,
  cartaz: (v) => texto(v) && /^(\/[\w-]+\.\w+)?$/.test(v),
  dataVista: (v) => v === '' || dataValida(v),
  onde: (v) => v == null || ['', 'cinema', 'streaming'].includes(v), // ausente em backups antigos
  nota: (v) => v === null || (typeof v === 'number' && v >= 0.5 && v <= 5 && Number.isInteger(v * 2)),
  comentarios: texto,
  premios: (v) => v == null || premiosValidos(v), // ausente em backups antigos
  tmdbEm: (v) => Number.isInteger(v) && v > 0,
  alteradoEm: (v) => Number.isInteger(v) && v > 0,
};

const soCamposConhecidos = (registro) =>
  Object.fromEntries(Object.keys(CAMPOS).map((campo) => [campo, registro[campo] ?? null]));

export function montarBackup(registros) {
  return JSON.stringify({
    formato: FORMATO,
    versao: VERSAO,
    exportadoEm: new Date().toISOString(),
    registros: registros.map(soCamposConhecidos),
  }, null, 2);
}

// Devolve os registros do arquivo. Um único erro recusa o arquivo inteiro.
export function lerBackup(conteudo) {
  let dados;
  try {
    dados = JSON.parse(conteudo.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file is not a backup: it could not be read.');
  }
  if (dados?.formato !== FORMATO || !Array.isArray(dados.registros)) {
    throw new Error('This file is not a My Movies backup.');
  }
  if (dados.versao !== VERSAO) {
    throw new Error('This backup comes from a different version of the app.');
  }
  dados.registros.forEach((registro, i) => {
    for (const [campo, regra] of Object.entries(CAMPOS)) {
      if (!regra(registro?.[campo])) {
        throw new Error(`Backup rejected: entry ${i + 1} has an invalid "${campo}" field. Nothing was imported.`);
      }
    }
  });
  return dados.registros.map(soCamposConhecidos);
}

// Compara arquivo e aparelho pelo id. Entra o que é novo ou, se o registro já
// existe, o que foi alterado por último. Nada do aparelho é apagado.
export function compararBackup(doArquivo, doAparelho) {
  const atuais = new Map(doAparelho.map((r) => [r.id, r]));
  const novos = new Map();
  const atualizados = new Map();
  for (const r of doArquivo) {
    const atual = atuais.get(r.id);
    if (atual && r.alteradoEm <= atual.alteradoEm) continue;
    (novos.has(r.id) || !atual ? novos : atualizados).set(r.id, r);
    atuais.set(r.id, r);
  }
  return { novos: [...novos.values()], atualizados: [...atualizados.values()] };
}
