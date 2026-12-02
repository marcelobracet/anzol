# Plano do Vitral no Anzol

Dono: Vitral. Definido em 02/12/2026, depois da redistribuição do Marcelo (01/12): o Marcelo segue no quiz (editor, steps, VSL); o Vitral fica com o **teste A/B**, o **rastreamento completo** e o **redesign da experiência do Studio**.

Regra: seguir as fases em ordem. Cada fase vira uma branch e um PR pequeno. Marcar `[x]` ao concluir.

## Combinados com o Marcelo

- Arquivos de uso comum (avisar antes e só somar campos): `src/features/quiz/document/schema.ts`, o player do runtime e o formulário de ofertas.
- Migrations: o Vitral usa a próxima livre (começando na `0008`). Combinar o número antes de criar.
- O editor do quiz é a última tela do redesign, combinada com o Marcelo.
- O runtime público fica fora do redesign enquanto houver A/B rodando.

## Fase 1 — Atribuição de compras (branch `feat/atribuicao-ab`)

Pré-requisito da etapa 7 do playbook e de qualquer A/B.

- [x] Migration `0008`: tabela `checkout_sessions` (xcod = sessão, quiz, versão, fbp, fbc, IP, user agent, URL, UTMs) com retenção de 30 dias; `purchases` ganha `xcod`, `version_id`, `utm`. A variante entra na fase 2.
- [x] Gerar `xcod` por sessão e anexar ao link do checkout junto das UTMs.
- [x] No `checkout_click`, gravar a navegação por `xcod` (IP e user agent do navegador, nunca do webhook).
- [x] Webhook Hotmart: ler `xcod`, e-mail e telefone (só para hash), ligar a compra à sessão, variante e UTMs.
- [x] Enviar Purchase pela CAPI: `event_id` = transação, `event_time` = aprovação, `value` e `currency`.
- [ ] Validar com compra de teste; depois desligar o Purchase nativo da Hotmart (senão conta em dobro).

## Fase 2 — Experimento A/B no servidor

- [x] Variantes = versões publicadas do quiz (2 ou 3, com peso), iniciadas e encerradas na tela de Versões. Migration `0009_experiments.sql`.
- [x] Sorteio fixo por visitante (cookie `anzol_vid`, token no caminho interno, página segue em cache); `?ab=X` força a variante.
- [x] Versão vista gravada em todo evento (validada no servidor) e na compra pelo `xcod`.
- [x] Variante também como parâmetro no GA4 e no Meta (`ab_variant` no Pixel, na CAPI, no GA4 e no Purchase).
- [ ] Teste no meio do fluxo (ponto de divisão dentro da versão). Depende de desvios no schema/player/editor: combinar com o Marcelo.
- [x] Diagrama de fluxo por etapa e versão na tela de Funil, com placar do teste (chance de ser a melhor, PR #33).

## Fase 3 — Mapa e captura do Studio

- [ ] Capturar todas as telas (claro/escuro, 1440/768, estados vazios e de erro).
- [ ] Inventário de problemas por tela (`design:design-critique`, `design:accessibility-review`) em `docs/studio-inventario.md`.
- [ ] Publicar o inventário para o time revisar.

## Fase 4 — Marca e fundações

- [x] 3 direções de marca; escolhida a Direção 3 · Linha (cobalto + âmbar só para dinheiro, Manrope + Inter).
- [x] Aplicar nos tokens de `src/app/globals.css`, escopados em `.studio` (PR #35).
- [x] Eliminar as cores avulsas fora dos tokens (aviso, sucesso, dinheiro).

## Fase 5 — Telas de dados no visual novo

- [x] Painel de experimentos: variantes lado a lado, do quiz à compra e ao upsell, com indicação de significância (tela de Versões e A/B; upsell = produto fora das ofertas da versão, atribuído pelo xcod).
- [ ] Funil e respostas refeitos, com corte por variante, campanha, anúncio e dispositivo. Skills: `dataviz`, `impecable`.

## Fase 6 — Telas restantes

- [ ] Lista de quizzes, configurações, versões, templates, login. Feito: lista em cartões, abas comuns do quiz e logo no login (PR #36); miolo de configurações, versões e templates no PR seguinte.
- [x] Editor do quiz, combinado com o Marcelo: etapa de Blocos com card por resposta, modelos e arrastar na prévia (PRs #34 e #37).

## Fase 7 — Eventos que faltam

- [ ] Webhook: abandono de carrinho, boleto/Pix gerado, recusa, upsell/downsell ligado ao pedido principal.
- [x] Visitante persistente (cookie `anzol_vid`), dispositivo, país, referrer e `fbclid` gravados em `events` (migration 0010).
- [x] `external_id` (hash do visitante) na CAPI, inclusive no Purchase; `value`/`currency` no Purchase.
- [ ] `value`/`currency` no InitiateCheckout (precisa do preço da oferta no clique).
- [x] Padrão de UTM com os IDs dinâmicos da Meta (campanha, conjunto, anúncio): `docs/utm-padrao.md`.

## Opcional

- Importar o gasto da Meta para ROAS dentro do Anzol (ou usar Utmify).
- Redesign do runtime depois do primeiro A/B fechado.

## Referências

- Organograma do Marcelo (playbook de ofertas SOURYV): etapas 3, 7, 9 e 10 e o teste A/B.
- `docs/rastreamento-server-side.md` (branch `origin/docs/rastreamento-server-side`): fluxo do `xcod` e o erro de usar IP do webhook.
- `.telemetry/audits/2026-12-02.md`: retrato do rastreamento atual.
