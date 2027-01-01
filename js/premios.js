// PRÊMIOS: histórico de premiações, buscado no Wikidata.
// O TMDB não fornece prêmios. O Wikidata é o banco de dados aberto ligado à
// Wikipédia: é gratuito, não pede chave e conhece o código do TMDB (P4947).

const SERVICO = 'https://query.wikidata.org/sparql';

// Consulta em SPARQL, parecida com SQL. Os quatro blocos unidos por UNION são:
// prêmios do filme, indicações do filme e, registrados na ficha de uma pessoa,
// prêmios e indicações dela por causa deste filme.
const consulta = (tmdbId) => `SELECT DISTINCT ?won ?award ?awardLabel ?date ?eventDate ?who ?whoLabel WHERE {
  ?film wdt:P4947 "${Number(tmdbId)}".
  { ?film p:P166 ?s. ?s ps:P166 ?award. BIND(true AS ?won) OPTIONAL { ?s pq:P1346 ?who } }
  UNION { ?film p:P1411 ?s. ?s ps:P1411 ?award. BIND(false AS ?won) OPTIONAL { ?s pq:P2453 ?who } }
  UNION { ?s pq:P1686 ?film; ps:P166 ?award. ?who p:P166 ?s. BIND(true AS ?won) }
  UNION { ?s pq:P1686 ?film; ps:P1411 ?award. ?who p:P1411 ?s. BIND(false AS ?won) }
  MINUS { ?s wikibase:rank wikibase:DeprecatedRank }
  OPTIONAL { ?s pq:P585 ?date }
  OPTIONAL { ?s pq:P805/wdt:P585 ?eventDate }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,pt,es,fr,it,de,ru". }
}`;

const semNome = (texto) => !texto || /^Q\d+$/.test(texto); // só o código, sem nome

// Junta as linhas do mesmo prêmio, no mesmo ano, em um item só.
export function organizar(linhas) {
  const itens = new Map();
  for (const l of linhas) {
    if (semNome(l.awardLabel?.value)) continue;
    // Filme escolhido pelo país para concorrer ao Oscar: é envio, não indicação.
    if (l.awardLabel.value.startsWith('International Submission')) continue;
    const ano = Number((l.eventDate ?? l.date)?.value.match(/^\d{4}/)?.[0]) || null;
    const venceu = l.won.value === 'true';
    const chave = `${l.award.value}|${ano}|${venceu}`;
    if (!itens.has(chave)) itens.set(chave, { nome: l.awardLabel.value, ano, venceu, quem: [] });
    const { quem } = itens.get(chave);
    const pessoa = l.whoLabel?.value;
    if (!semNome(pessoa) && !quem.includes(pessoa)) quem.push(pessoa);
  }
  // Quem venceu também foi indicado: a indicação só fica se citar outra pessoa.
  for (const [chave, item] of itens) {
    const vitoria = !item.venceu && itens.get(chave.replace(/false$/, 'true'));
    if (!vitoria) continue;
    item.quem = item.quem.filter((p) => !vitoria.quem.includes(p));
    if (!item.quem.length) itens.delete(chave);
  }
  return [...itens.values()].sort((a, b) =>
    (a.ano ?? 9999) - (b.ano ?? 9999) || b.venceu - a.venceu || a.nome.localeCompare(b.nome, 'en'));
}

const jaBuscados = new Map(); // evita repetir a consulta enquanto o app está aberto

// Devolve { em: quando foi buscado, lista: [...] }.
export async function buscarPremios(tmdbId) {
  if (!jaBuscados.has(tmdbId)) {
    const url = new URL(SERVICO);
    url.searchParams.set('format', 'json');
    url.searchParams.set('query', consulta(tmdbId));
    const resposta = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!resposta.ok) throw new Error(`Wikidata: erro ${resposta.status}`);
    const dados = await resposta.json();
    jaBuscados.set(tmdbId, { em: Date.now(), lista: organizar(dados.results.bindings) });
  }
  return jaBuscados.get(tmdbId);
}
