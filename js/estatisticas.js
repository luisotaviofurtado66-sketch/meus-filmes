// ESTATÍSTICAS: só cálculo. Recebe os registros e devolve os totais,
// sem mexer na tela nem no banco.

// Conta quantas vezes cada valor aparece, como uma tabela de totais.
function contar(registros, valoresDe) {
  const totais = new Map();
  for (const r of registros) {
    for (const valor of new Set(valoresDe(r))) totais.set(valor, (totais.get(valor) ?? 0) + 1);
  }
  return [...totais];
}

const maisVistos = (lista) =>
  lista.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en')).slice(0, 8);

export function calcular(registros) {
  const notas = registros.filter((r) => r.nota !== null).map((r) => r.nota);
  const somar = (numeros) => numeros.reduce((soma, n) => soma + n, 0);
  return {
    sessoes: registros.length,
    filmes: new Set(registros.map((r) => r.tmdbId)).size,
    minutos: somar(registros.map((r) => r.duracao ?? 0)),
    media: notas.length ? somar(notas) / notas.length : null,
    porAno: contar(registros, (r) => [r.dataVista.slice(0, 4) || 'No date'])
      .sort((a, b) => b[0].localeCompare(a[0])),
    porLugar: maisVistos(contar(registros, (r) => [r.onde ?? ''])),
    porGenero: maisVistos(contar(registros, (r) => r.generos)),
    porDiretor: maisVistos(contar(registros, (r) => r.diretores)),
  };
}
