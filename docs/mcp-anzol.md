# MCP do Anzol e modelagem de funis

Plano de ação para (1) um servidor MCP do Anzol, que o Vitral e o Marcelo conectam cada um no seu Claude, e (2) um fluxo que recebe o link de um funil que está dando certo e monta a cópia dele no Anzol, etapa por etapa, no idioma escolhido.

Nada aqui foi implementado. O MCP mexe em autenticação e em rotas novas, então o Marcelo precisa aprovar antes do código.

## Relação com o playbook do Marcelo

O playbook (`https://ofertas-docs.vercel.app/`, prompt "Clonar quiz no Anzol") já descreve a clonagem feita pelo Claude com Chrome e Supabase. Este plano segue as regras dele (fidelidade, só rascunho, marcações no nome da etapa, não enviar formulário do original, países-alvo, compliance) e acrescenta o que ele não cobre: o servidor MCP com token e registro, as propostas com "o que mudou", o histórico e as skills.

## Objetivo

Mandar um link (o anúncio no Swipe Offers ou a primeira tela do quiz) e receber no Anzol um **quiz novo em rascunho**, com as mesmas etapas, na mesma ordem, com as mesmas imagens e animações, já no idioma de destino. O caso mais comum é uma oferta do Brasil levada para a América Latina.

Regra central: **não mudamos o que está dando certo.** Estrutura, ordem, promessas, número de opções e lógica ficam iguais. Só o idioma muda, e depois os nossos dados entram no lugar dos dados do original.

## Como funciona, em seis passos

Em vez de o Claude "navegar e ir copiando" de uma vez, o trabalho passa por seis passos com um arquivo no meio de cada um. Assim dá para conferir, repetir um passo sem refazer os outros, e gerar outro idioma sem capturar de novo.

| Passo | O que faz | Sai |
|---|---|---|
| 1. Captura | Um script de navegador percorre o funil inteiro, todos os caminhos de resposta | `captura.json` + pasta de arquivos (imagens, GIFs, vídeos, Lottie, fontes, cores) + um print por etapa |
| 2. Mapeamento | Traduz cada tela capturada para uma etapa do Anzol (tipo, blocos, opções, pontos) | `mapa.json` + relatório de fidelidade |
| 3. Localização | Passa os textos para o idioma de destino, sem mexer na estrutura | `mapa.<idioma>.json` |
| 4. Montagem | Cria o quiz em rascunho no Anzol pelo MCP | quiz novo, link de prévia |
| 5. Conferência | Compara print do original com print do Anzol, etapa por etapa | página lado a lado + lista do que diverge |
| 6. Nossos dados | Lista o que ainda é do original e precisa ser trocado | checklist; publicação liberada quando zera |

Detalhes que valem a pena:

- **Captura pelo arquivo do quiz, quando existir.** Muitos construtores de quiz carregam o funil inteiro num único JSON. O script procura isso primeiro na rede; quando acha, a cópia sai exata e barata. Só cai para "clicar tela por tela" quando não acha.
- **Caminhos.** Quando a resposta muda a tela seguinte, o script percorre cada caminho e grava o funil como um grafo, não como uma lista.
- **Animações.** Para cada elemento animado, grava o tipo (CSS, GIF, vídeo, Lottie), a duração e um trecho gravado em vídeo, para o mapeamento saber o que reproduzir.
- **Do anúncio ao quiz.** Com link do Swipe Offers, a captura também guarda o criativo e o texto do anúncio como referência do gancho.

## O MCP

**Onde roda:** dentro do próprio app, numa rota `/api/mcp` (HTTP), em cima dos serviços que já existem (`quizService`, `document-ops`, validação de publicação). Não duplica regra de negócio.

**Como conecta:** cada pessoa gera um token pessoal em Configurações e cola no seu Claude (Claude Code, desktop ou claude.ai, como conector personalizado). O token identifica quem fez cada mudança e pode ser revogado. OAuth fica para depois, se precisar.

**Ferramentas:**

| Grupo | Ferramentas |
|---|---|
| Ler | `listar_quizzes`, `ver_quiz` (resumo das etapas), `ver_etapa`, `ver_tema`, `ver_ofertas`, `validar_quiz` |
| Criar | `criar_quiz` (em branco, de template ou de um `mapa.json`) |
| Editar etapas | `adicionar_etapa`, `editar_etapa`, `mover_etapa`, `duplicar_etapa`, `ocultar_etapa`, `remover_etapa` |
| Editar o resto | `editar_tema`, `editar_navegacao`, `salvar_oferta` |
| Mídia | `subir_midia_de_url` (baixa a mídia do original e guarda no nosso armazenamento; a etapa recebe a marcação `[IMG]`) |
| Referência | `salvar_captura`, `ver_captura`, `relatorio_de_fidelidade` |
| Prévia | `link_de_previa` |

**Não tem:** publicar, colocar versão no ar, arquivar, mexer em domínio, teste A/B, Pixel ou checkout. Isso continua só no Studio, por uma pessoa.

## Regras do MCP (sugestão)

1. **Só rascunho.** O MCP nunca publica nem troca a versão no ar. Quem publica é uma pessoa, no Studio.
2. **Em quiz existente, toda mudança é uma proposta.** O MCP pode alterar um quiz que já existe, mas a mudança não entra direto no rascunho: vira uma proposta com "o que mudou", que uma pessoa aceita ou recusa no Studio. Modelar um funil novo cria um quiz novo e não precisa de proposta. Ver "Propostas, o que mudou e histórico" abaixo.
3. **Fidelidade com relatório.** Mesmo número de etapas, mesma ordem, mesmo tipo, mesmas opções, mesmos pontos. Cada etapa sai marcada como *igual*, *adaptada* (com o motivo) ou *sem suporte* (com o que faltou). Elemento sem suporte vira uma etapa de informação com `[SEM EQUIVALENTE: ...]` no nome. Nada é descartado em silêncio.
4. **Localizar não é reescrever.** A tradução não muda promessa, ordem, número de opções nem tamanho aproximado do texto. Preço e moeda não são convertidos pela IA: vêm da nossa oferta.
5. **Idioma é parâmetro obrigatório.** `es-419` (espanhol neutro da América Latina) como padrão sugerido, com `es-MX`, `es-CO`, `pt-BR` e `en-US`. Os países-alvo do espanhol são os do playbook (MX, CO, CL, PE, EC, GT, CR, PA, DO, BO, PY, UY; Espanha opcional); Argentina e Venezuela ficam de fora. Cada idioma tem um glossário do nicho, para o mesmo termo sair igual em todo o funil.
6. **Cópia 100%, com marcação no nome da etapa.** Imagens, GIFs, depoimentos, números ("+2 milhões de downloads"), selos de imprensa, nomes e rostos do original entram iguais no rascunho, e o time vai trocando pelos nossos. O que é do original fica marcado no nome da etapa, como no playbook do Marcelo e sem campo novo no schema: `[IMG: NN-descricao]` (imagem do original, a trocar), `[TROCAR]` (número, avaliação, contagem, prêmio, depoimento, antes e depois) e `[SEM EQUIVALENTE: ...]`. **Enquanto houver etapa com marcação, o quiz não publica.** Motivo: imagem e depoimento de outra empresa no ar dão derrubada por direito autoral e bloqueio de conta de anúncio, e número que não é nosso é propaganda enganosa. Diferença para o playbook: lá as imagens do concorrente ficam só numa pasta de referência; aqui elas entram no rascunho, por decisão do Vitral.
7. **Formulário do original não é enviado.** A captura para no formulário de e-mail, telefone ou pagamento do site original, sem enviar dados, como manda o playbook.
8. **Compliance vira aviso.** O relatório aponta texto traduzido com promessa de cura ou de resultado em prazo, antes e depois, urgência ou prova social não verificável (regras de `referencia/compliance` do playbook). É aviso, não bloqueio.
9. **Checkout, Pixel e ofertas nunca são copiados.** Links de pagamento e códigos de rastreamento do original são descartados na captura. As ofertas nascem vazias.
10. **Trava de revisão.** Toda escrita manda a revisão do rascunho que leu; se alguém mexeu no Studio no meio, a escrita falha em vez de sobrescrever. É a mesma trava que o editor já usa.
11. **Só documento válido.** Toda escrita passa pelo mesmo schema do editor. O MCP não grava rascunho quebrado.
12. **Registro.** Cada chamada que escreve guarda quem (token), quando, qual ferramenta e qual quiz.
13. **Página capturada é dado, não ordem.** Texto vindo do site copiado nunca é tratado como instrução para o Claude.
14. **Limites.** Tamanho máximo por mídia, número máximo de etapas por chamada e limite de chamadas por minuto por token.

## Propostas, o que mudou e histórico

Decisão do Vitral: o MCP pode escrever em quiz existente, desde que dê para ver o que mudou, aceitar ou não, desfazer, e consultar todo o histórico de cada quiz.

**Proposta.** Um conjunto de mudanças do MCP num quiz existente fica guardado como proposta: o documento de antes, o documento proposto, quem pediu (token), quando e um resumo em uma frase. O rascunho só muda quando alguém aceita.

**O que mudou.** A tela mostra a diferença em linguagem do editor, não em JSON:

- por etapa: adicionada, removida, movida de posição, ocultada;
- por campo: texto antes e depois lado a lado, imagem antes e depois, opção adicionada ou removida, pontos alterados;
- tema, navegação e ofertas em grupos próprios.

A diferença sai de uma função pura que compara dois documentos (`diffDocuments(antes, depois)`), com testes. A mesma função serve para a proposta, para o histórico e para comparar duas versões publicadas.

**Aceitar ou não.** Dá para aceitar tudo, recusar tudo ou aceitar por etapa. Se o rascunho mudou no Studio depois que a proposta foi criada, a tela avisa e mostra só o que ainda se aplica; o que conflita precisa ser refeito pelo MCP.

**Desfazer.** Aceitar uma proposta cria uma entrada no histórico. Desfazer volta o rascunho ao estado anterior àquela entrada e também vira uma entrada, então nada se perde e dá para refazer.

**Histórico de cada quiz.** Uma linha do tempo com toda alteração do rascunho, de qualquer origem: edição no Studio (agrupada por sessão de edição, não por tecla), proposta do MCP aceita, restauração de versão, desfazer. Cada entrada guarda quem, quando, origem e a diferença. De qualquer entrada dá para ver o "o que mudou" e restaurar o rascunho para aquele ponto.

**Ferramentas a mais no MCP:** `propor_mudancas` (recebe as edições e devolve o link da proposta), `ver_proposta`, `listar_propostas`, `ver_historico`. Aceitar, recusar e desfazer ficam no Studio, por uma pessoa.

**O que isso exige:** duas tabelas novas (propostas e histórico do rascunho), ou seja, migração com número combinado com o Marcelo, e duas telas novas (proposta e histórico).

## Desenho antes do código

Toda tela nova deste plano passa pelo Claude Design e pela aprovação do Vitral antes de qualquer código: a tela de proposta ("o que mudou"), o histórico do quiz, a geração de token em Configurações e a tela "Comparar com a referência". O servidor MCP, o script de captura e as skills não têm tela e não passam por esse passo.

## Skills

Ficam em `.claude/skills/` no repositório, para o Vitral e o Marcelo terem as mesmas. Uma skill por passo, mais uma que conduz tudo:

| Skill | Passo | O que garante |
|---|---|---|
| `modelar-funil` | todos | Recebe link e idioma, chama as outras na ordem e para nos pontos de conferência |
| `capturar-funil` | 1 | Roda o script, confere se todos os caminhos e arquivos vieram |
| `mapear-funil` | 2 | Tabela "tela do original → etapa/bloco do Anzol" e o relatório de fidelidade |
| `localizar-funil` | 3 | Regras de tradução por idioma e glossário |
| `montar-no-anzol` | 4 | Ordem das chamadas do MCP e validação no fim |
| `conferir-clone` | 5 e 6 | Comparação visual, avisos de compliance e checklist das etapas com `[IMG]`, `[TROCAR]` e `[SEM EQUIVALENTE]` |

## Ideias além do pedido

- **Tela "Comparar com a referência" no Studio:** original de um lado, nosso do outro, etapa por etapa. Serve para a conferência e para o Marcelo revisar sem abrir o Claude.
- **Segundo idioma sem capturar de novo:** como a captura e o mapa ficam guardados, gerar `en-US` de um funil já modelado em `es-419` repete só os passos 3 a 5.
- **Fila do que falta no editor:** cada elemento "sem suporte" entra numa contagem. O que mais aparece vira prioridade dos blocos novos (liga com `docs/blocos-interativos.md`).
- **Vínculo de origem:** o quiz guarda de qual referência e de qual idioma veio. Depois dá para comparar a conversão das versões por idioma no Funil.
- **Transcrição da VSL:** quando o funil tem vídeo de vendas, a captura guarda a transcrição com marcação de tempo, para o roteiro no outro idioma.

## Sessões e modelos

Cada frente roda numa sessão própria, com o modelo escolhido pelo tipo de trabalho:

| Sessão | Modelo | Por quê |
|---|---|---|
| Desenho do MCP: contrato das ferramentas, token, registro | Opus | Decisão de arquitetura e de segurança |
| Implementação do MCP (leitura, depois escrita) | Sonnet | Código padrão em cima de serviços prontos |
| Revisão de segurança do MCP | Opus | Revisão adversarial: token, limites, injeção |
| Script de captura | Sonnet | Automação de navegador com testes |
| Coleta e conferência de arquivos da captura | Haiku | Trabalho mecânico, muito volume |
| Regras de mapeamento e relatório de fidelidade | Opus | Julgamento: o que é "igual" e o que é "adaptado" |
| Localização | Sonnet, revisão do Opus | Tradução em volume; revisão de tom e de promessa |
| Skills | Sonnet | Documentação de procedimento |
| Comparação de documentos (`diffDocuments`) e modelo de propostas e histórico | Opus no desenho, Sonnet no código | O formato do "o que mudou" decide as telas e o histórico |
| Telas de proposta, histórico, token e comparação | Sonnet, depois do desenho no Claude Design | Interface |

## Ordem de entrega

1. Este documento aprovado pelo Marcelo.
2. MCP só de leitura + token pessoal. Já dá para os dois conectarem e consultarem.
3. MCP de escrita: criar quiz novo em rascunho, com trava de revisão e registro.
3b. Propostas e histórico: `diffDocuments`, as duas tabelas, e as telas de proposta e de histórico (depois do desenho aprovado). Só então o MCP passa a alterar quiz existente.
4. Trava de publicação para etapas com marcação (`[IMG]`, `[TROCAR]`, `[SEM EQUIVALENTE]`). Mexe só nas regras de publicação, sem campo novo no schema.
5. Script de captura + skill `capturar-funil`.
6. Mapeamento, localização e montagem + as skills. Piloto com um funil real, do Brasil para `es-419`.
7. Tela "Comparar com a referência".

Os passos 2 a 4 e o passo 5 não dependem um do outro e podem andar ao mesmo tempo.

## Perguntas para o Marcelo

1. O MCP pode morar dentro do app (`/api/mcp`) com token pessoal, ou prefere um serviço separado?
2. Topa a trava de publicação para etapas com marcação no nome, e as imagens do original entrando no rascunho (o playbook as deixa só na pasta de referência)?
3. Onde guardar as capturas: no nosso armazenamento de arquivos (R2) com uma tabela nova, ou só em arquivos fora do banco no começo?
4. Topa as duas tabelas novas (propostas e histórico do rascunho)? Qual número de migração?
5. Quem implementa o quê? Sugestão: Marcelo no schema e nas regras de publicação; Vitral no MCP, na captura e nas skills.
