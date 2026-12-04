# Anzol

Plataforma interna para criar quizzes pré-VSL. Studio (privado) e Runtime (quizzes públicos) no mesmo app Next.js, separados por host em `src/proxy.ts`.

## Rodar local

```bash
nvm use            # Node 24 (.nvmrc)
npm install
cp .env.example .env.local   # preencha; AUTH_DEV_BYPASS_EMAIL libera o Studio em localhost
npm run dev
```

Com `STUDIO_HOST=localhost`, o Studio abre em http://localhost:3000. Domínios de oferta podem ser simulados com `*.localhost` (ex.: http://oferta.localhost:3000).

Banco: aplique `supabase/migrations/` no projeto Supabase, em ordem.

### Usar tudo sem banco

Em `npm run dev` sem `SUPABASE_URL`, quizzes, domínios, eventos e compras ficam em memória (somem ao reiniciar) e o cadastro na Vercel é simulado. Dá para criar no Studio, publicar, ligar `oferta.localhost` e abrir http://oferta.localhost:3000. Só vale em `next dev`.

### Ver o runtime sem banco

Em `npm run dev`, http://demo.localhost:3000 serve um quiz de demonstração e http://demo.localhost:3000/vsl uma VSL com timer (`src/features/runtime/demo-document.ts`). Só existe em `next dev`; em build de produção e previews esse host vai ao banco como qualquer outro.

## Studio

- `/quizzes/<id>`: editor em 3 colunas (steps com arrastar, preview no player real, propriedades/tema). Salva sozinho (debounce, lock otimista por `draft_revision`); rascunho inválido não é salvo.
- Publicar congela a revisão atual em `quiz_versions` (`publish_quiz()`, migration 0003) e invalida as tags do runtime.
- `/quizzes/<id>/settings`: dados, domínios (cadastro automático na Vercel via `VERCEL_API_TOKEN`), duplicar e arquivar.
- Upload: assinatura no servidor (`CLOUDINARY_API_KEY/SECRET`), envio direto do browser ao Cloudinary.

## Runtime

- Rota interna `/r/[host]/[[...slug]]`: raiz do domínio = `domains.default_quiz_id`; `/{slug}` = quiz ligado ao domínio em `quiz_domains`.
- Lê só a versão publicada (`published_quiz()` no Postgres), nunca o rascunho.
- Cache com `'use cache'` + tags `runtime:host:<host>` e `runtime:quiz:<id>`; publicar invalida as tags.
- Imagens via Cloudinary (`CLOUDINARY_CLOUD_NAME`); GIFs são entregues como mp4.
- VSL: vídeo do Cloudflare R2 (arquivo mp4 direto) ou HLS do Bunny Stream (`BUNNY_CDN_HOST`, hls.js só quando precisa); barra 1-(1-x)^k; CTA aos `showAt` segundos assistidos (lembrado no localStorage; no Studio aceita `300`, `300s`, `2m30s` ou `2:30`). Quem volta à página escolhe entre continuar ou ver do início. Sem vídeo, mostra um espaço reservado.
- Formato da página (Tema > "O que o visitante vê"): **Quiz + VSL** ou **Só VSL**. No modo só VSL aparece apenas o primeiro step VSL, com faixa no topo, headline, descrição, vídeo em pé (9:16) ou deitado e o botão; os outros steps ficam guardados. Template pronto: "Página só VSL".
- Checkout: promo enquanto `expiresAt` não passa, senão preço cheio. `utm_*`, `src` e `sck` da URL do quiz substituem os do link; nada mais é repassado.
- Toast de compras: `GET /api/t/purchases` (só no domínio da oferta) devolve primeiro nome, cidade e país de compras aprovadas reais.

## Vídeo no R2

O Studio envia o vídeo direto do navegador para o bucket (URL assinada pelo servidor, válida por 1 hora). No plano gratuito do R2 cabem 10 GB e a saída de dados (egress) não é cobrada.

1. Crie o bucket: `npx wrangler r2 bucket create anzol-media`.
2. Em **R2 > anzol-media > Settings**, ligue um **Custom Domain** (ex.: `media.seudominio.com`). O endereço `r2.dev` tem limite de requisições e não serve para anúncios.
3. **CORS** do bucket (Settings > CORS policy), trocando o host do Studio:
   ```json
   [{ "AllowedOrigins": ["https://studio.seudominio.com", "http://localhost:3000"], "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
   ```
4. Em **R2 > Manage API Tokens**, crie um token **Object Read & Write** só para esse bucket e preencha `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` e `R2_PUBLIC_BASE_URL` (o custom domain).
5. Exporte o vídeo em MP4 (H.264 + AAC). Até ~12 min em 1080p, fica entre 150 e 400 MB.

Também dá para subir o arquivo pelo painel do R2 e colar a URL pública no campo "Ou cole a URL do vídeo".

## Verificação (tudo precisa estar verde)

| Comando | Verde quando |
|---|---|
| `npm test` | todos os testes passam |
| `npm run typecheck` | sem saída, exit 0 |
| `npm run lint` | sem erros |
| `npm run build` | build concluído sem erro |

## Roteamento

| Host | Comportamento |
|---|---|
| `STUDIO_HOST` | Studio; exige sessão (cookie `anzol_studio_session`, e-mail em `STUDIO_ALLOWED_EMAILS`). Sem sessão, página vai para `/entrar` e `/api/studio/*` responde 401. `/api/webhooks/*` passa sem sessão (auth própria). |
| `BLOCKED_HOSTS` e subdomínios | 404 sempre |
| Qualquer outro | Runtime: reescrito para `/r/[host]/...`; Studio, webhooks e rotas internas dão 404 |

O bypass de auth (`AUTH_DEV_BYPASS_EMAIL`) só funciona em `next dev` e em previews da Vercel; produção ignora.

## Login do Studio

E-mail + senha, sem e-mail de confirmação. `/entrar` tem "Entrar" e "Criar conta"; só e-mails de `STUDIO_ALLOWED_EMAILS` criam conta (a tela não diz se o e-mail está na lista). Todos veem e editam os mesmos quizzes: a conta não é dona de dados.

- Senha: scrypt (N=2^17, r=8, p=1), mínimo 10 caracteres. Tabela `studio_users` (migration 0007).
- Sessão: JWT HS256 assinado com `STUDIO_SESSION_SECRET`, cookie httpOnly, `Secure`, `SameSite=Lax`, 30 dias. Cada request confere o e-mail contra a lista.
- Rate limit (tabela `studio_login_failures`, janela de 15 min): 5 erros por e-mail, 20 por IP; 10 cadastros recusados por IP.
- Esqueceu a senha ou alguém criou a conta antes do dono: apague a linha em `studio_users` (SQL editor do Supabase) e a pessoa cria de novo.

## Rastreamento

Conceitos (rastreamento x trackeamento) e plano do envio server-side do Purchase: [docs/rastreamento-server-side.md](docs/rastreamento-server-side.md).

- `POST /api/t` (domínio da oferta): quiz_start, step_view, vsl_view, lead, checkout_click. Grava em `events` (único por `event_id`) e, para PageView, ViewContent, Lead e InitiateCheckout, chama a Conversions API com o **mesmo `event_id`** do `fbq` (a Meta deduplica). Limite de 60 eventos/min por IP por instância.
- Consentimento: exigido quando o locale do quiz é europeu **ou** o IP é do EEE/UK/CH (`x-vercel-ip-country`, via `GET /api/t/geo`). Sem aceite, o Pixel não carrega e a CAPI não é chamada; o funil interno continua contando.
- Lead: e-mail e telefone (E.164 com libphonenumber) validados no navegador e no servidor; na CAPI vão com SHA-256.
- `META_CAPI_TOKEN` só no servidor.

## Webhook Hotmart

`POST https://<STUDIO_HOST>/api/webhooks/hotmart` com `X-HOTMART-HOTTOK` (= `HOTMART_HOTTOK`). Idempotente por `order_id` (reembolso/chargeback só atualiza o status). Grava só primeiro nome, cidade e país.

**Atribuição (migration 0008):** o link do checkout leva `xcod` = id da sessão do quiz. No `checkout_click` o Anzol grava em `checkout_sessions` a navegação do lead (IP, user agent, `fbp`, `fbc`, URL, UTMs; só com consentimento quando exigido). No webhook, o `xcod` liga a compra ao quiz, à versão e às UTMs dessa sessão (o `productId` vira plano B) e, se aprovada, o Anzol envia o **Purchase pela CAPI** com `event_id` = transação, valor, moeda e e-mail/telefone do comprador só em hash. Depois de validar com compra de teste, desligue o Purchase nativo da Hotmart no pixel (senão conta em dobro). `purge_checkout_sessions()` apaga sessões com mais de 30 dias.

## Funil

`/quizzes/<id>/funnel`: sessões únicas por step da versão publicada, cliques no checkout e compras aprovadas; 7/30/90 dias, versão atual ou todas.

## Versões e templates

- `/quizzes/<id>/versions`: cada publicação é uma versão imutável. **Colocar no ar** faz rollback (só troca `published_version_id` e invalida o cache do runtime; não cria versão nova). **Copiar para o rascunho** traz a versão para edição (com lock otimista). Há pré-visualização de cada versão.
- Templates: salve o rascunho em Configurações do quiz; use em "Novo quiz → Começar de"; gerencie em `/templates`. Há um template padrão no código (`BUILT_IN_TEMPLATES`). Templates antigos passam por `parseDocument`, então migram junto com o schema.
