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

// Leiaute do registro: nome do campo e a regra que ele precisa cumprir.
const CAMPOS = {
  id: (v) => texto(v) && /^[\w-]{1,64}$/.test(v),
  tmdbId: (v) => Number.isInteger(v) && v > 0,
  titulo: (v) => texto(v) && v !== '',
  tituloOriginal: texto,
  ano: inteiroOuNulo,
  diretores: listaDeTextos,
  elenco: listaDeTextos,
  duracao: inteiroOuNulo,
  generos: listaDeTextos,
  sinopse: texto,
  cartaz: (v) => texto(v) && /^(\/[\w-]+\.\w+)?$/.test(v),
  dataVista: (v) => v === '' || dataValida(v),
  nota: (v) => v === null || (typeof v === 'number' && v >= 0.5 && v <= 5 && Number.isInteger(v * 2)),
  comentarios: texto,
  tmdbEm: (v) => Number.isInteger(v) && v > 0,
  alteradoEm: (v) => Number.isInteger(v) && v > 0,
};

const soCamposConhecidos = (registro) =>
  Object.fromEntries(Object.keys(CAMPOS).map((campo) => [campo, registro[campo]]));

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
    throw new Error('Este arquivo não é um backup: não consegui lê-lo.');
  }
  if (dados?.formato !== FORMATO || !Array.isArray(dados.registros)) {
    throw new Error('Este arquivo não é um backup do Meus Filmes.');
  }
  if (dados.versao !== VERSAO) {
    throw new Error('Este backup é de uma versão diferente do app.');
  }
  dados.registros.forEach((registro, i) => {
    for (const [campo, regra] of Object.entries(CAMPOS)) {
      if (!regra(registro?.[campo])) {
        throw new Error(`Backup recusado: registro ${i + 1}, campo "${campo}" inválido. Nada foi importado.`);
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
