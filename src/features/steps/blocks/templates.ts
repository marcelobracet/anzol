import { newId } from "../shared/primitives";
import type { Block, BlockType } from "./schema";

// Bloco novo com texto de exemplo, para a pessoa só trocar.
export function newBlock(type: BlockType): Block {
  const id = newId();
  switch (type) {
    case "title":
      return { id, type, text: "Seu plano personalizado" };
    case "text":
      return { id, type, body: "Escreva aqui uma mensagem curta." };
    case "card":
      return { id, type, icon: "sparkles", title: "Nova dica", body: "Explique em uma frase por que isso ajuda." };
    case "answerCard":
      return { id, type, icon: "heart", byOption: [], fallback: { title: "Seu perfil", body: "Texto para quem não respondeu a pergunta." } };
    case "quote":
      return { id, type, text: "Em 3 semanas já senti a diferença.", author: "Nome, idade · cidade" };
    case "timeline":
      return { id, type, items: ["Semana 1 · Começo", "Semana 2 · Ritmo", "Semana 3 · Avanço", "Semana 4 · Resultado"] };
    case "media":
      return { id, type };
    case "voiceNote":
      return { id, type, voiceNote: { senderName: "Equipe", senderColor: "#1f9d55", ambience: { kind: "none", volume: 20 } } };
    case "button":
      return { id, type, action: { type: "advance" } };
    case "badge":
      return { id, type, text: "Teste gratuito", placement: "flow" };
    case "leadForm":
      return {
        id,
        type,
        fields: {
          name: { enabled: true, required: true, label: "Nome" },
          email: { enabled: true, required: true, label: "E-mail" },
          phone: { enabled: false, required: false, label: "WhatsApp" },
        },
      };
    case "loading":
      return {
        id,
        type,
        messages: [
          { text: "Analisando suas respostas…", durationMs: 1500 },
          { text: "Montando seu plano…", durationMs: 1500 },
        ],
      };
    case "timer":
      // Nasce sem oferta válida: o editor só oferece o Contador quando há oferta, e troca o id abaixo.
      return { id, type, offerId: "sem_oferta", title: "Sua oferta termina em", expiredText: "A oferta acabou." };
    case "percentages":
      return {
        id,
        type,
        format: "cards",
        items: [
          { id: newId(), label: "Compatibilidade", value: 84 },
          { id: newId(), label: "Resultado esperado", value: 92 },
        ],
        durationMs: 3000,
        start: "stagger",
        showCheck: true,
        lockButton: false,
        colors: { low: "#E5484D", mid: "#F2B705", high: "#2F9E5B" },
      };
    case "options":
      return {
        id,
        type,
        optionStyle: "card",
        layout: "list",
        selection: { mode: "single", autoAdvance: true },
        options: [
          { id: newId(), label: "Opção 1", score: 0, tags: [] },
          { id: newId(), label: "Opção 2", score: 0, tags: [] },
        ],
      };
  }
}

export const BLOCK_TEMPLATES = {
  cards: { label: "Resultado com cards", hint: "Título, card por resposta e duas dicas", types: ["title", "answerCard", "card", "card"] },
  proof: { label: "Prova social", hint: "Título e dois depoimentos", types: ["title", "quote", "quote"] },
  timeline: { label: "Linha do tempo", hint: "Título, linha do tempo e imagem", types: ["title", "timeline", "media"] },
  beforeAfter: { label: "Antes e depois", hint: "Título, imagem e texto", types: ["title", "media", "text"] },
} as const satisfies Record<string, { label: string; hint: string; types: BlockType[] }>;
export type BlockTemplate = keyof typeof BLOCK_TEMPLATES;

export function templateBlocks(template: BlockTemplate): Block[] {
  return BLOCK_TEMPLATES[template].types.map(newBlock);
}
