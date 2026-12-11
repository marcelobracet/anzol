import { newId } from "@/features/steps/shared/primitives";
import type { Step } from "@/features/steps/schema";
import { QuizDocument, SCHEMA_VERSION } from "@/features/quiz/document/schema";
import type { Captura, Tela } from "./captura";
import { linearizar, type Posicao } from "./linearizar";
import { montarTema } from "./tema";

// Captura (grafo de telas) → rascunho de QuizDocument (lista de etapas).
// Tudo que não tem equivalente exato vai marcado no nome da etapa ([IMG], [TROCAR], [SEM EQUIVALENTE]),
// e a regra playbook-marker do publish-rules impede publicar enquanto alguma marcação existir.

export type Situacao = "igual" | "adaptada" | "sem_suporte";
export type ItemRelatorio = {
  stepId: string;
  telaId: string;
  tipo: Step["type"];
  situacao: Situacao;
  motivo: string;
  marcacoes: string[];
};
export type Mapeamento = { documento: QuizDocument; relatorio: ItemRelatorio[]; avisos: string[] };

const MAX_ETAPAS = 60;
const MAX_OPCOES = 12;
const MAX_TEXTO = 500;
const MAX_NOME = 80;

const CAMPO_EMAIL = /e-?mail|correo/i;
const CAMPO_TELEFONE = /phone|telefone|whats|celular|tel\b/i;
const CAMPO_NOME = /\bnome\b|\bname\b|nombre/i;
const PROVA_SOCIAL = /\d+[.,]?\d*\s*(mil|k|milh|thousand|million)?\s*(pessoas|clientes|alunos|people|customers|users)|★|⭐|avalia[çc]|depoimento|review|testimon/i;
const EMOJI_INICIAL = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*/u;

const cortar = (texto: string, max = MAX_TEXTO) => (texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);
const limpar = (texto: string) => texto.replace(/\s+/g, " ").trim();
const slug = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "imagem";

type Contexto = { captura: Captura; saidas: Map<string, Captura["grafo"]["arestas"]>; avisos: string[] };

function camposPessoais(tela: Tela) {
  const casa = (re: RegExp) => (c: Tela["campos"][number]) => re.test(`${c.tipo} ${c.nome} ${c.placeholder}`);
  const achar = (re: RegExp, tipo?: string) => tela.campos.find((c) => c.tipo === tipo || casa(re)(c));
  return {
    email: achar(CAMPO_EMAIL, "email"),
    phone: achar(CAMPO_TELEFONE, "tel"),
    name: tela.campos.find((c) => casa(CAMPO_NOME)(c) && !casa(CAMPO_EMAIL)(c)),
  };
}

function rotuloBotao(tela: Tela): string | undefined {
  const botao = tela.clicaveis.find((c) => c.destino === "interno" && limpar(c.rotulo));
  return botao ? cortar(limpar(botao.rotulo), 60) : undefined;
}

// Opções: rótulos distintos das arestas "opcao" que saem da tela; sem elas, os clicáveis internos.
function opcoesDaTela(tela: Tela, ctx: Contexto): string[] {
  const deArestas = (ctx.saidas.get(tela.id) ?? []).filter((a) => a.acao === "opcao").map((a) => limpar(a.rotulo));
  const base = deArestas.length >= 2 ? deArestas : tela.clicaveis.filter((c) => c.destino === "interno").map((c) => limpar(c.rotulo));
  return [...new Set(base.filter(Boolean))];
}

function marcacoesDeMidia(tela: Tela, ctx: Contexto, indice: number): string[] {
  const marcas: string[] = [];
  const midias = ctx.captura.midias.filter((m) => tela.midias.includes(m.url) || m.telas.includes(tela.id));
  const imagem = midias.find((m) => m.tipo === "imagem" || m.tipo === "gif");
  if (imagem) {
    const nome = imagem.arquivo?.replace(/\.[a-z0-9]+$/i, "") ?? tela.titulo;
    marcas.push(`[IMG: ${String(indice + 1).padStart(2, "0")}-${slug(nome)}]`);
  }
  if (midias.some((m) => m.tipo === "lottie")) marcas.push("[SEM EQUIVALENTE: lottie]");
  if (midias.some((m) => m.tipo === "video")) marcas.push("[SEM EQUIVALENTE: vídeo]");
  return marcas;
}

function montarNome(base: string, marcas: string[]): string {
  const sufixo = marcas.join(" ");
  if (!sufixo) return cortar(base, MAX_NOME);
  const espaco = MAX_NOME - sufixo.length - 1;
  // Marcações têm prioridade: são elas que travam a publicação.
  return espaco >= 4 ? `${cortar(base, espaco)} ${sufixo}` : cortar(sufixo, MAX_NOME);
}

function etapaDaTela(tela: Tela, ctx: Contexto, indice: number) {
  const textos = tela.textos.map(limpar).filter(Boolean);
  const titulo = cortar(textos[0] ?? (limpar(tela.titulo) || `Etapa ${indice + 1}`));
  const pessoais = camposPessoais(tela);
  const id = newId();
  const marcas: string[] = [];
  const motivos: string[] = [];

  if (pessoais.email || pessoais.phone || pessoais.name) {
    const campo = (achado: Tela["campos"][number] | undefined, rotulo: string) => ({
      enabled: Boolean(achado),
      required: achado?.obrigatorio ?? false,
      label: rotulo,
      ...(achado?.placeholder ? { placeholder: cortar(limpar(achado.placeholder)) } : {}),
    });
    ctx.avisos.push(`Etapa ${indice + 1}: formulário sem consentimento; adicione a política de privacidade do Anzol`);
    motivos.push("Formulário de contato");
    const outros = tela.campos.length - [pessoais.email, pessoais.phone, pessoais.name].filter(Boolean).length;
    if (outros > 0) marcas.push("[SEM EQUIVALENTE: campos extras]");
    return {
      step: {
        id,
        type: "leadForm" as const,
        title: textos[0] ? titulo : "Seus dados",
        ...(textos[1] ? { subtitle: cortar(textos[1]) } : {}),
        fields: { name: campo(pessoais.name, "Nome"), email: campo(pessoais.email, "E-mail"), phone: campo(pessoais.phone, "WhatsApp") },
        ctaLabel: rotuloBotao(tela) ?? "Continuar",
      },
      marcas,
      motivos,
    };
  }

  const campoNumero = tela.campos.find((c) => c.tipo === "number" || /idade|age|peso|weight|altura|height/i.test(`${c.nome} ${c.placeholder}`));
  if (campoNumero) {
    marcas.push("[SEM EQUIVALENTE: campo de número]");
    motivos.push("Campo de número virou pergunta com faixas");
    const faixas = ["18–24", "25–34", "35–44", "45–54", "55+"];
    return {
      step: {
        id,
        type: "question" as const,
        title: titulo,
        selection: { mode: "single" as const, autoAdvance: true },
        options: faixas.map((label) => ({ id: newId(), label, score: 0, tags: [] })),
      },
      marcas,
      motivos,
    };
  }

  const opcoes = opcoesDaTela(tela, ctx);
  if (opcoes.length >= 2) {
    if (opcoes.length > MAX_OPCOES) {
      ctx.avisos.push(`Etapa ${indice + 1}: ${opcoes.length} opções, ficaram as ${MAX_OPCOES} primeiras`);
      marcas.push("[TROCAR]");
    }
    const usados = new Set(opcoes);
    const restantes = textos.filter((t) => !usados.has(t));
    return {
      step: {
        id,
        type: "question" as const,
        title: cortar(restantes[0] ?? titulo),
        ...(restantes[1] ? { subtitle: cortar(restantes[1]) } : {}),
        selection: { mode: "single" as const, autoAdvance: true },
        options: opcoes.slice(0, MAX_OPCOES).map((rotulo) => {
          const emoji = EMOJI_INICIAL.exec(rotulo);
          const label = cortar(emoji ? rotulo.slice(emoji[0].length) : rotulo) || rotulo;
          return { id: newId(), label, ...(emoji && emoji[1].length <= 8 ? { emoji: emoji[1] } : {}), score: 0, tags: [] };
        }),
      },
      marcas,
      motivos: [...motivos, "Pergunta de escolha única"],
    };
  }

  const botao = rotuloBotao(tela);
  const corpo = textos.slice(1).filter((t) => t !== botao).join("\n\n");
  if (PROVA_SOCIAL.test(textos.join(" "))) marcas.push("[TROCAR]");
  return {
    step: {
      id,
      type: "info" as const,
      title: titulo,
      ...(corpo ? { body: cortar(corpo, 5000) } : {}),
      ctaLabel: botao ?? "Continuar",
    },
    marcas,
    motivos: [...motivos, "Tela de texto"],
  };
}

export function mapearCaptura(captura: Captura): Mapeamento {
  if (!captura.telas.length) throw new Error("Captura sem telas: nada para mapear");
  const avisos = [...captura.avisos];
  const { ordem, avisos: avisosOrdem } = linearizar(captura);
  avisos.push(...avisosOrdem);

  const saidas = new Map<string, Captura["grafo"]["arestas"]>();
  for (const a of captura.grafo.arestas) saidas.set(a.de, [...(saidas.get(a.de) ?? []), a]);
  const ctx: Contexto = { captura, saidas, avisos };
  const telas = new Map(captura.telas.map((t) => [t.id, t]));

  let posicoes: Posicao[] = ordem;
  if (posicoes.length > MAX_ETAPAS) {
    avisos.push(`${posicoes.length} telas; o Anzol aceita ${MAX_ETAPAS} etapas, as demais ficaram de fora`);
    posicoes = posicoes.slice(0, MAX_ETAPAS);
  }

  const relatorio: ItemRelatorio[] = [];
  const steps = posicoes.flatMap((pos, indice) => {
    const tela = telas.get(pos.telaId);
    if (!tela) return [];
    const { step, marcas, motivos } = etapaDaTela(tela, ctx, indice);
    marcas.unshift(...marcacoesDeMidia(tela, ctx, indice));
    if (pos.ramo !== null) {
      marcas.push(`[SEM EQUIVALENTE: ramo de "${cortar(pos.ramo || "outra resposta", 30)}"]`);
      motivos.push("Só aparece em parte dos caminhos");
    }
    const completa = { ...step, name: montarNome(limpar(tela.titulo) || step.title, marcas), hidden: pos.ramo !== null };
    relatorio.push({
      stepId: step.id,
      telaId: tela.id,
      tipo: step.type,
      situacao: marcas.some((m) => m.startsWith("[SEM EQUIVALENTE")) ? "sem_suporte" : marcas.length ? "adaptada" : "igual",
      motivo: motivos.join("; "),
      marcacoes: marcas,
    });
    return [completa];
  });

  const documento = QuizDocument.parse({ schemaVersion: SCHEMA_VERSION, theme: montarTema(captura, avisos), steps });
  return { documento, relatorio, avisos };
}
