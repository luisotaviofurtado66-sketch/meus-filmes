# Como o app funciona, para quem vem de COBOL e Pascal

## Três diferenças principais

1. **Não há compilação.** O navegador lê os arquivos-fonte e os executa.
2. **O programa não corre do início ao fim.** Ele monta a tela e fica à espera. Cada toque chama uma rotina, como no Delphi com `OnClick`. Em COBOL batch, seria como trocar a sequência de `PERFORM` por "quando acontecer X, execute Y".
3. **Algumas operações demoram, e o programa não para.** Consultar a internet ou o banco é assíncrono. A palavra `await` significa "continue desta linha quando a resposta chegar".

| No código | Equivale a |
|---|---|
| `import` / `export` | `uses` e a seção `interface` de uma unit Pascal; `CALL` de subprograma em COBOL |
| `const` / `let` | valor que não será reatribuído / variável comum |
| `{ titulo: 'X', ano: 2002 }` | `record` do Pascal; item de grupo `01` com níveis `05` |
| `[a, b, c]` | `array`; `OCCURS`, mas sem tamanho fixo |
| `(r) => r.nota` | pequena função sem nome: recebe `r`, devolve `r.nota` |
| `lista.filter(...)` | percorrer a lista e ficar com quem passa no `IF` |
| `lista.map(...)` | percorrer a lista e transformar cada item |
| `try` / `catch` | `try..except`; `ON EXCEPTION` |
| `a ?? b` | `a`, ou `b` se `a` não existir |

## O registro

Cada vez que você vê um filme, um registro é gravado. Em COBOL, seria mais ou menos:

```cobol
01 REGISTRO.
   05 ID              chave primária, gerada pelo app
   05 TMDB-ID         código do filme no TMDB
   05 TITULO, TITULO-ORIGINAL, ANO, DURACAO, SINOPSE, CARTAZ
   05 DIRETORES, ELENCO, GENEROS     (tabelas)
   05 IDS-DIRETORES, IDS-ELENCO      (tabelas: códigos no TMDB, na mesma ordem dos nomes)
   05 DATA-VISTA      AAAA-MM-DD, ou vazio
   05 ONDE            'cinema', 'streaming' ou vazio
   05 NOTA            0,5 a 5, ou nulo
   05 COMENTARIOS
   05 PREMIOS         (tabela: nome, ano, venceu, quem) e data da busca
   05 TMDB-EM         quando os dados vieram do TMDB
   05 ALTERADO-EM     quando você mexeu no registro pela última vez
```

Um filme visto duas vezes gera dois registros, com `ID` diferentes e o mesmo `TMDB-ID`.

## Arquivo por arquivo

### `index.html` — o formulário vazio
Lembra a `SCREEN SECTION`: define a moldura, com a área central e os quatro botões de baixo. A área central começa vazia; o `app.js` a preenche. Traz também uma regra de segurança que só permite conversar com o TMDB e o Wikidata.

### `estilo.css` — a aparência
Só cores, tamanhos e posições, sem lógica. As cores são variáveis no topo do arquivo; o tema escuro troca os valores. Para mudar a cor do app, altere `--destaque` (ela aparece duas vezes: tema claro e escuro).

### `js/app.js` — o programa principal
É o `PROCEDURE DIVISION`, ou o `begin..end.` do programa Pascal. Partes:

- **Utilidades:** formatar data, número e tempo, e criar elementos na tela (`el`).
- **Uma função por tela:** `telaLista`, `telaAdicionar`, `telaNovo`, `telaEditar`, `telaFilme`, `telaPessoa`, `telaEstatisticas`, `telaConfig`. Cada uma lê o que precisa e devolve o conteúdo.
- **`ROTAS` e `navegar`:** funcionam como um `EVALUATE` ou `case`. O final do endereço (`#/estatisticas`, por exemplo) decide qual função chamar.
- **`renovarDadosAntigos`:** ao abrir, busca de novo os dados do TMDB com mais de 5 meses, pois os termos deles proíbem guardá-los por mais de 6. Sua data, nota e comentários não mudam. Também renova, uma vez, todos os registros quando o leiaute dos dados do TMDB muda (constante `MARCA_DADOS`). Para isso, é preciso abrir o app com internet e chave de vez em quando.

### `js/banco.js` — acesso aos dados
É a `FILE-CONTROL` com as rotinas de `READ`, `WRITE` e `DELETE`. O IndexedDB se parece com um arquivo `INDEXED` (VSAM KSDS) com `RECORD KEY IS ID`. As gravações usam transação: ou tudo entra, ou nada entra. A chave do TMDB fica em outro lugar, o `localStorage`, longe dos filmes.

### `js/tmdb.js` — conversa com o TMDB
É como um subprograma que recebe um título e devolve uma lista. Ele monta o endereço, envia a chave, trata erros e converte a resposta para o nosso leiaute de registro. Só este módulo fala com a API. Os dados vêm sempre em inglês (constante `IDIOMA`). Se um nome ainda vier em cirílico, converte letra por letra com uma tabela, como um `INSPECT CONVERTING` em que uma letra pode virar várias (`ж` → `zh`).

### `js/premios.js` — as premiações
O TMDB não fornece prêmios, então este módulo consulta o Wikidata, o banco de dados aberto ligado à Wikipédia, pelo código do filme no TMDB. Depois faz uma quebra de controle por prêmio e ano, para juntar linhas repetidas. O resultado fica gravado no registro, no campo `PREMIOS`, e é renovado quando você abre a ficha e ele tem mais de 30 dias. As premiações de uma pessoa seguem o mesmo caminho, mas não são gravadas: a página da pessoa precisa de internet. A lista depende do que os voluntários cadastraram e pode estar incompleta.

### `js/backup.js` — exportar e importar
`CAMPOS` é o leiaute com a regra de cada campo, como uma crítica de entrada em lote. Na exportação, só saem os campos do leiaute, por isso a chave não vai junto. Na importação, um erro recusa o lote inteiro. A mescla é um *balanced line* por `ID`: o novo entra; no repetido, vale o alterado por último; nada é apagado. Por consequência, um filme que você excluiu volta se importar um backup antigo que o contenha.

### `js/estatisticas.js` — os totais
Só cálculo: acumuladores e contagem por grupo, como um relatório com quebra de controle. Não mexe na tela nem no banco.

### `sw.js` — o funcionamento sem internet
O *service worker* roda em segundo plano, parecido com um programa residente (TSR) do DOS, e intercepta os pedidos à rede. Para os arquivos do app, tenta a internet e, se falhar, usa a cópia guardada. Para os cartazes, usa primeiro a cópia. As consultas à API passam direto, sem cópia, para a chave não ficar guardada ali.

Ao criar um arquivo novo no app, acrescente-o à lista `ARQUIVOS`.

### `manifest.webmanifest` — a ficha de instalação
Nome, ícones e cores que o celular usa ao instalar.

### `icones/`
O ícone do app em vários tamanhos e o logotipo oficial do TMDB, que os termos exigem.

## Um percurso completo: adicionar um filme

1. Você digita. Após 0,4 segundo de pausa, `telaAdicionar` chama `buscarFilmes`, do `tmdb.js`.
2. Você toca em um resultado. O endereço vira `#/novo/598` e `navegar` chama `telaNovo`.
3. `detalhesDoFilme` traz diretor, elenco, duração, gêneros e sinopse.
4. Você toca em Save. O app junta os dados do TMDB com os seus e `banco.gravar` grava o registro.
5. O endereço muda para a ficha, e `telaFilme` lê o registro recém-gravado e o mostra.
