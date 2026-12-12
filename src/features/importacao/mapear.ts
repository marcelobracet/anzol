import { Step } from "@/features/steps/schema";
import { newId, type Media } from "@/features/steps/shared/primitives";
import type { z } from "zod";
import type { Capturada, MidiaCapturada, TelaCapturada } from "./captura";

// Mapeamento captura -> etapas do Anzol. Função pura: sem rede, sem banco. A tabela de decisões está em docs/importar-funil.md.

export type ModoNavegacao = "encaixar" | "ramificar";
type MediaValue = z.infer<typeof Media>;

export type OpcoesMapeamento = {
  /** IDs das telas a importar (padrão: todas). A ordem final segue o grafo, não esta lista. */
  telas?: readonly string[];
  /** `encaixar`: tudo em sequência, sem marcar ramos. `ramificar`: mesma ordem, mas ramos e pontos de decisão ficam marcados. */
  modoNavegacao: ModoNavegacao;
  /** Mídia já guardada (Cloudinary/R2) para a mídia capturada. Sem resolver ou sem resposta, a etapa fica sem mídia, com marcação e aviso. */
  resolverMidia?: (midia: MidiaCapturada) => MediaValue | null;
  /** IDs das etapas (testes passam um contador). */
  gerarId?: () => string;
};

export type Ramificacao = {
  telaId: string;
  etapaId: string;
  opcoes: { rotulo: string; paraTelaId: string | null; paraEtapaId: string | null }[];
};

export type ItemRelatorio = {
  telaId: string;
  etapaId: string;
  tipo: Step["type"];
  /** igual = sem ressalva; adaptada = tem aviso ou marcação de troca; sem-suporte = parte do original não tem equivalente. */
  situacao: "igual" | "adaptada" | "sem-suporte";
  marcacoes: string[];
  avisos: string[];
};

export type ResultadoMapeamento = {
  etapas: Step[];
  navegacao: {
    /** Mesmos campos de `settings` do documento. O mapeamento nunca muda isto em quiz existente. */
    settings: { showProgress: boolean; allowBack: boolean; mode: "quiz" };
    /** Tela -> etapa, na ordem final. */
    sequencia: { telaId: string; etapaId: string }[];
    /** O schema não tem rota por resposta: a ramificação do original fica só aqui (e nas marcações do nome). */
    ramificacoes: Ramificacao[];
  };
  relatorio: ItemRelatorio[];
  avisos: string[];
};

const NOME_MAX = 80;
const TEXTO_MAX = 500;
const RICO_MAX = 5000;

// ---- heurísticas de texto ----

const LOADING = /carregando|analisando|calculando|preparando|processando|gerando|loading|analyzing|calculating|cargando|analizando|procesando|preparando|generando/i;
// Números, avaliações, contagens, preços, prêmios, depoimentos e selos de imprensa: nada disso é nosso.
const TROCAR_NUMERO = /\d[\d.,]*\s*(\+|%|mil\b|k\b|m\b|milh(?:ões|ão)|millones?|millions?|usu[aá]rios?|users?|downloads?|avalia[cç][õo]es|reviews?|estrelas|stars?|clientes|customers|alunos|mulheres|mujeres|women|pessoas|personas|people)|[★⭐]|\b\d[.,]\d\s*\/\s*5\b|R\$\s*\d|US?\$\s*\d|€\s*\d|\d\s*€/i;
const TROCAR_PALAVRA = /depoimento|testimonial|testimonio|antes e depois|before and after|antes y despu[eé]s|pr[eê]mio|award|premiad|as seen on|visto em|visto en|apareceu em|aparecio en/i;
const ASPAS = /["“”«»]/;

export const ehDadoPessoal = (c: { tipo: string; nome: string; placeholder: string }): "email" | "phone" | "name" | null => {
  const t = `${c.nome} ${c.placeholder}`;
  if (c.tipo === "email" || /e-?mail|correo/i.test(t)) return "email";
  if (c.tipo === "tel" || /tel|phone|fone|whats|celular|m[oó]vil/i.test(t)) return "phone";
  if (/(^|\W)(nome|name|nombre)(\W|$)/i.test(t)) return "name";
  return null;
};

const slug = (s: string, max = 24) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");

const curto = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`);

function descricaoDaMidia(m: MidiaCapturada): string {
  try {
    const arq = new URL(m.url).pathname.split("/").pop() ?? "";
    return slug(arq.replace(/\.[a-z0-9]{2,5}$/i, ""), 20) || "imagem";
  } catch {
    return "imagem";
  }
}

/** Nome da etapa com as marcações no fim; o que passar de 80 caracteres corta o título, nunca a marcação. */
export function montarNome(base: string, marcacoes: string[]): string {
  let marcas = marcacoes.join(" ");
  for (let teto = 60; marcas.length > NOME_MAX - 8 && teto >= 12; teto -= 8) {
    marcas = marcacoes.map((m) => (m.length > teto ? `${m.slice(0, teto - 1)}]` : m)).join(" ");
  }
  if (marcas.length > NOME_MAX) marcas = marcas.slice(0, NOME_MAX);
  if (!marcas) return curto(base.trim() || "Etapa", NOME_MAX);
  const espaco = NOME_MAX - marcas.length - 1;
  const titulo = espaco >= 4 ? curto(base.trim(), espaco) : "";
  return titulo ? `${titulo} ${marcas}` : marcas;
}

// ---- ordem ----

/** Ordem topológica pela captura: quem converge vem depois de todos os que levam a ele; arestas de volta são ignoradas. */
function ordenar(telas: TelaCapturada[], arestas: Capturada["grafo"]["arestas"]): { ordem: TelaCapturada[]; diretas: Capturada["grafo"]["arestas"] } {
  const idx = new Map(telas.map((t, i) => [t.id, i]));
  const validas = arestas.filter((a) => idx.has(a.de) && idx.has(a.para) && a.de !== a.para);
  const saindo = new Map<string, typeof validas>();
  for (const a of validas) saindo.set(a.de, [...(saindo.get(a.de) ?? []), a]);

  const volta = new Set<(typeof validas)[number]>();
  const estado = new Map<string, 1 | 2>();
  const dfs = (id: string) => {
    estado.set(id, 1);
    for (const a of saindo.get(id) ?? []) {
      if (estado.get(a.para) === 1) volta.add(a);
      else if (!estado.has(a.para)) dfs(a.para);
    }
    estado.set(id, 2);
  };
  for (const t of telas) if (!estado.has(t.id)) dfs(t.id);

  const diretas = validas.filter((a) => !volta.has(a));
  const grau = new Map(telas.map((t) => [t.id, 0]));
  for (const a of diretas) grau.set(a.para, (grau.get(a.para) ?? 0) + 1);
  const pronta = telas.filter((t) => grau.get(t.id) === 0).map((t) => idx.get(t.id)!);
  const ordem: TelaCapturada[] = [];
  while (pronta.length) {
    pronta.sort((a, b) => a - b);
    const t = telas[pronta.shift()!];
    ordem.push(t);
    for (const a of diretas.filter((x) => x.de === t.id)) {
      const g = (grau.get(a.para) ?? 1) - 1;
      grau.set(a.para, g);
      if (g === 0) pronta.push(idx.get(a.para)!);
    }
  }
  return { ordem, diretas };
}

// ---- mapeamento ----

type Contexto = {
  captura: Capturada;
  midiasPorUrl: Map<string, MidiaCapturada>;
  resolver: (m: MidiaCapturada) => MediaValue | null;
  gerarId: () => string;
  contadorImg: { n: number };
};

type Montada = { step: Record<string, unknown>; marcacoes: string[]; sem: string[]; avisos: string[]; titulo: string };

const imagemOuGif = (m: MidiaCapturada) => m.tipo === "imagem" || m.tipo === "gif";

function montarTela(tela: TelaCapturada, ctx: Contexto, posicao: number): Montada {
  const avisos: string[] = [];
  const marcacoes: string[] = [];
  const semMotivos: string[] = [];
  const cortar = (s: string, max: number, onde: string) => {
    if (s.length <= max) return s;
    avisos.push(`Texto cortado em ${max} caracteres (${onde}).`);
    return curto(s, max);
  };

  const arestas = ctx.captura.grafo.arestas.filter((a) => a.de === tela.id);
  const noCheckout = new Set(ctx.captura.grafo.nos.filter((n) => n.tipo === "checkout").map((n) => n.id));
  const rotulos = new Set(tela.clicaveis.map((c) => c.rotulo));
  const corpo = tela.textos.filter((t) => !rotulos.has(t));
  const titulo = cortar(corpo[0] ?? (tela.titulo.trim() || `Etapa ${posicao + 1}`), TEXTO_MAX, "título");
  const resto = corpo.slice(1);
  const textoRico = (partes: string[], onde: string) => (partes.length ? cortar(partes.join("\n\n"), RICO_MAX, onde) : undefined);

  // mídias
  const midias = tela.midias.map((u) => ctx.midiasPorUrl.get(u)).filter((m): m is MidiaCapturada => !!m && m.tipo !== "fonte");
  for (const m of midias.filter(imagemOuGif).slice(0, 3)) {
    ctx.contadorImg.n += 1;
    marcacoes.push(`[IMG: ${String(ctx.contadorImg.n).padStart(2, "0")}-${descricaoDaMidia(m)}]`);
  }
  const imagens = midias.filter(imagemOuGif);
  if (imagens.length > 3) {
    ctx.contadorImg.n += imagens.length - 3;
    avisos.push(`Só as 3 primeiras imagens receberam marcação [IMG] (a tela tem ${imagens.length}).`);
  }
  for (const m of midias.filter((x) => x.tipo === "video" || x.tipo === "lottie")) {
    semMotivos.push(m.tipo === "video" ? "vídeo" : "Lottie");
    avisos.push(m.tipo === "video" ? "Vídeo do original: monte o VSL no Studio (precisa de vídeo e oferta)." : "Animação Lottie não tem equivalente no Anzol.");
  }
  const resolvidas = midias.map((m) => ({ m, media: ctx.resolver(m) }));
  for (const r of resolvidas.filter((x) => !x.media && x.m.tipo !== "lottie")) avisos.push(`Mídia não guardada, etapa ficou sem ela: ${r.m.url}`);
  const usaveis = resolvidas.filter((x): x is { m: MidiaCapturada; media: MediaValue } => !!x.media);
  const primeira = usaveis[0]?.media;
  if (usaveis.length > 1) avisos.push(`${usaveis.length - 1} mídia(s) a mais na tela não couberam na etapa: ${usaveis.slice(1).map((u) => u.m.url).join(", ")}`);
  const soImagem = (m: MediaValue | undefined) => (m && (m.kind === "image" || m.kind === "animated") ? m : undefined);

  // trocar
  const alvoTrocar = tela.textos.filter((t) => TROCAR_NUMERO.test(t) || TROCAR_PALAVRA.test(t) || (ASPAS.test(t) && t.length >= 40));
  if (alvoTrocar.length) {
    marcacoes.push("[TROCAR]");
    avisos.push(`Conteúdo que não é nosso (número, avaliação, preço ou depoimento): ${alvoTrocar.map((t) => `"${curto(t, 60)}"`).join("; ")}`);
  }

  // animações
  const vistas = new Set<string>();
  for (const a of tela.animacoes) {
    const k = `${a.tipo}|${a.nome}|${a.duracaoMs}`;
    if (vistas.has(k)) continue;
    vistas.add(k);
    avisos.push(`Animação ${a.tipo === "css-animation" ? "CSS" : "de transição"} "${a.nome ?? "?"}" (${a.duracaoMs} ms) em ${a.elemento}: sem equivalente nesta etapa, não copiada.`);
  }

  const base = { id: ctx.gerarId(), hidden: false };
  const sem = (motivo: string) => semMotivos.push(motivo);

  // 1. formulário
  if (tela.campos.length > 0) {
    const achados = tela.campos.map((c) => ({ c, tipo: ehDadoPessoal(c) }));
    const pessoal = achados.filter((a) => a.tipo);
    const outros = achados.filter((a) => !a.tipo);
    if (pessoal.length > 0) {
      const campo = (tipo: "name" | "email" | "phone", rotulo: string) => {
        const a = pessoal.find((p) => p.tipo === tipo);
        return {
          enabled: !!a,
          required: a?.c.obrigatorio ?? false,
          label: cortar(a ? a.c.placeholder.trim() || a.c.nome || rotulo : rotulo, TEXTO_MAX, "campo"),
        };
      };
      if (outros.length) sem(`campo ${outros.map((o) => o.c.nome || o.c.tipo).join(" e ")}`);
      avisos.push("Formulário de dados pessoais: a captura parou aqui, sem enviar nada. O restante do funil não foi capturado.");
      const botoes = tela.clicaveis.filter((c) => c.tag === "button" || c.tag === "input");
      return {
        titulo,
        marcacoes,
        sem: semMotivos,
        avisos,
        step: {
          ...base,
          type: "leadForm",
          title: titulo,
          subtitle: resto[0] ? cortar(resto[0], TEXTO_MAX, "subtítulo") : undefined,
          fields: { name: campo("name", "Nome"), email: campo("email", "E-mail"), phone: campo("phone", "Telefone") },
          ctaLabel: botoes.at(-1)?.rotulo ?? "Continuar",
        },
      };
    }
    sem(`campo livre ${tela.campos.map((c) => c.nome || c.tipo).join(" e ")}`);
    return { titulo, marcacoes, sem: semMotivos, avisos, step: { ...base, type: "info", title: titulo, body: textoRico(resto, "texto"), media: primeira, ctaLabel: tela.clicaveis.at(-1)?.rotulo ?? "Continuar" } };
  }

  // 2. pergunta
  const vistos = new Set<string>();
  const opcoes = arestas.filter((a) => a.acao === "opcao" && !vistos.has(a.rotulo) && vistos.add(a.rotulo));
  if (opcoes.length >= 2) {
    const ordenadas = [...opcoes].sort((a, b) => tela.clicaveis.findIndex((c) => c.rotulo === a.rotulo) - tela.clicaveis.findIndex((c) => c.rotulo === b.rotulo));
    if (ordenadas.length > 12) avisos.push(`A pergunta tem ${ordenadas.length} opções; o Anzol aceita 12. Ficaram as 12 primeiras.`);
    return {
      titulo,
      marcacoes,
      sem: semMotivos,
      avisos,
      step: {
        ...base,
        type: "question",
        title: titulo,
        subtitle: resto[0] ? cortar(resto[0], TEXTO_MAX, "subtítulo") : undefined,
        footnote: resto.length > 1 ? cortar(resto.slice(1).join(" "), TEXTO_MAX, "rodapé") : undefined,
        media: primeira,
        selection: { mode: "single", autoAdvance: true },
        layout: "list",
        options: ordenadas.slice(0, 12).map((a) => ({ id: ctx.gerarId(), label: cortar(a.rotulo, TEXTO_MAX, "opção"), score: 0, tags: [] })),
      },
    };
  }

  // 3. oferta (a tela que leva ao checkout)
  const paraCheckout = arestas.find((a) => noCheckout.has(a.para));
  if (paraCheckout) {
    avisos.push("A tela leva ao checkout do original: o link e a oferta são postos no Studio antes de publicar.");
    return {
      titulo,
      marcacoes,
      sem: semMotivos,
      avisos,
      step: { ...base, type: "result", variants: [], fallback: { title: titulo, body: textoRico(resto, "texto"), media: primeira }, ctaLabel: cortar(paraCheckout.rotulo, TEXTO_MAX, "botão") },
    };
  }

  const continuar = arestas.find((a) => a.acao === "continuar");
  const cta = continuar?.rotulo ?? tela.clicaveis[0]?.rotulo;

  // 4. carregando
  if (tela.clicaveis.length === 0 && (LOADING.test(tela.textos.join(" ")) || tela.animacoes.length > 0)) {
    const mensagens = resto.length ? resto : [titulo];
    const maior = Math.max(0, ...tela.animacoes.map((a) => a.duracaoMs));
    const dur = Math.min(10_000, Math.max(300, maior > 0 ? Math.round(maior / mensagens.length) : 2000));
    return {
      titulo,
      marcacoes,
      sem: semMotivos,
      avisos,
      step: { ...base, type: "loading", media: soImagem(primeira), title: titulo, messages: mensagens.slice(0, 10).map((t) => ({ text: cortar(t, TEXTO_MAX, "mensagem"), durationMs: dur })) },
    };
  }

  // 5. prova social: várias imagens + depoimento
  const fotos = usaveis.filter((u) => u.media.kind === "image" || u.media.kind === "animated");
  if (fotos.length >= 2 && alvoTrocar.length > 0 && semMotivos.length === 0) {
    return {
      titulo,
      marcacoes,
      sem: semMotivos,
      avisos,
      step: {
        ...base,
        type: "socialProof",
        title: titulo,
        items: fotos.slice(0, 10).map((f, i) => ({ id: ctx.gerarId(), image: f.media, caption: resto[i] ? cortar(resto[i], TEXTO_MAX, "legenda") : undefined, consentConfirmed: false })),
        ctaLabel: cta ?? "Continuar",
      },
    };
  }

  // 6. informação
  if (!cta) avisos.push("Tela sem botão para avançar; a etapa ficou com o botão padrão.");
  if (opcoes.length === 1) avisos.push(`Só uma opção levou adiante ("${opcoes[0].rotulo}"); virou informação com botão.`);
  return {
    titulo,
    marcacoes,
    sem: semMotivos,
    avisos,
    step: { ...base, type: "info", title: titulo, body: textoRico(resto, "texto"), media: primeira, ctaLabel: cortar(cta ?? "Continuar", TEXTO_MAX, "botão") },
  };
}

export function mapearCaptura(captura: Capturada, opcoes: OpcoesMapeamento): ResultadoMapeamento {
  const gerarId = opcoes.gerarId ?? newId;
  const escolhidas = opcoes.telas ? new Set(opcoes.telas) : null;
  const avisos: string[] = [];
  const selecionadas = captura.telas.filter((t) => !escolhidas || escolhidas.has(t.id));
  for (const id of escolhidas ?? []) if (!captura.telas.some((t) => t.id === id)) avisos.push(`Tela ${id} não existe na captura e foi ignorada.`);

  const { ordem, diretas } = ordenar(selecionadas, captura.grafo.arestas);
  const ctx: Contexto = {
    captura,
    midiasPorUrl: new Map(captura.midias.map((m) => [m.url, m])),
    resolver: opcoes.resolverMidia ?? (() => null),
    gerarId,
    contadorImg: { n: 0 },
  };

  const montadas = ordem.map((t, i) => ({ tela: t, ...montarTela(t, ctx, i) }));
  const etapaDe = new Map(montadas.map((m) => [m.tela.id, m.step.id as string]));

  // ramificações: tela com opções que levam a destinos diferentes dentro da seleção
  const ramificacoes: Ramificacao[] = [];
  for (const m of montadas) {
    const saidas = diretas.filter((a) => a.de === m.tela.id && a.acao === "opcao");
    if (new Set(saidas.map((a) => a.para)).size < 2) continue;
    ramificacoes.push({
      telaId: m.tela.id,
      etapaId: etapaDe.get(m.tela.id)!,
      opcoes: saidas.map((a) => ({ rotulo: a.rotulo, paraTelaId: a.para, paraEtapaId: etapaDe.get(a.para) ?? null })),
    });
  }
  const ramificadas = new Set(ramificacoes.map((r) => r.telaId));
  const ramoDe = new Map<string, string>();
  for (const m of montadas) {
    const entrando = diretas.filter((a) => a.para === m.tela.id);
    if (entrando.length > 0 && entrando.every((a) => a.acao === "opcao" && ramificadas.has(a.de)) && new Set(entrando.map((a) => a.rotulo)).size === 1) ramoDe.set(m.tela.id, entrando[0].rotulo);
  }

  const etapas: Step[] = [];
  const relatorio: ItemRelatorio[] = [];
  for (const m of montadas) {
    const sem = [...m.sem];
    const avisosTela = [...m.avisos];
    let ramoMarca: string[] = [];
    if (opcoes.modoNavegacao === "ramificar") {
      const r = ramificacoes.find((x) => x.telaId === m.tela.id);
      if (r) sem.push(`ramificação de ${r.opcoes.length}`);
      const ramo = ramoDe.get(m.tela.id);
      if (ramo) ramoMarca = [`[RAMO: ${curto(ramo, 20)}]`];
    } else if (ramificacoes.some((r) => r.telaId === m.tela.id)) {
      avisosTela.push("Ramificação por resposta achatada: todos passam por todas as telas dos ramos, em sequência.");
    }
    const montar = (motivos: string[]) => [...m.marcacoes, ...(motivos.length ? [`[SEM EQUIVALENTE: ${motivos.join(", ")}]`] : []), ...ramoMarca];
    let marcacoes = montar(sem);
    const candidata = { ...m.step, name: montarNome(m.titulo, marcacoes) };
    let parsed = Step.safeParse(candidata);
    if (!parsed.success) {
      avisosTela.push(`A etapa não passou no schema (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}); virou informação.`);
      sem.push("etapa inválida");
      marcacoes = montar(sem);
      parsed = Step.safeParse({ id: m.step.id, hidden: false, type: "info", name: montarNome(m.titulo, marcacoes), title: curto(m.titulo, TEXTO_MAX), body: curto(m.tela.textos.join("\n\n"), RICO_MAX) || undefined, ctaLabel: "Continuar" });
      if (!parsed.success) throw new Error(`Não foi possível mapear a tela ${m.tela.id}: ${parsed.error.message}`);
    }
    etapas.push(parsed.data);
    relatorio.push({
      telaId: m.tela.id,
      etapaId: parsed.data.id,
      tipo: parsed.data.type,
      situacao: sem.length ? "sem-suporte" : marcacoes.length || avisosTela.length ? "adaptada" : "igual",
      marcacoes,
      avisos: avisosTela,
    });
    for (const a of avisosTela) avisos.push(`${curto(m.titulo, 40)}: ${a}`);
  }

  if (captura.checkoutsEncontrados.length) avisos.push(`O original leva ao checkout (${captura.checkoutsEncontrados.join(", ")}). Nenhum link é copiado: crie a oferta no Studio.`);
  if (etapas.length > 60) throw new Error(`O Anzol aceita 60 etapas e a seleção tem ${etapas.length}. Escolha menos telas.`);

  return {
    etapas,
    navegacao: { settings: { showProgress: true, allowBack: true, mode: "quiz" }, sequencia: montadas.map((m) => ({ telaId: m.tela.id, etapaId: etapaDe.get(m.tela.id)! })), ramificacoes },
    relatorio,
    avisos,
  };
}
