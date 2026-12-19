import type { Offer } from "@/features/quiz/document/schema";
import type { BlockType } from "@/features/steps/blocks/schema";
import type { BlockStyle } from "@/features/steps/blocks/style";
import type { Step } from "@/features/steps/schema";
import type { EditorIssue } from "../document-ops";

export type StepFormProps<S extends Step = Step> = {
  step: S;
  onChange: (step: S) => void;
  issues?: EditorIssue[];
  cloudName?: string;
  offers: Offer[];
  quizId?: string; // pasta do upload de vídeo
  steps?: Step[]; // etapas do quiz (ex.: card que muda conforme uma pergunta)
  // Bloco aberto na etapa de blocos, compartilhado com a prévia (clicar lá abre aqui).
  activeBlockId?: string | null;
  onActiveBlock?: (id: string | null) => void;
  // "Usar em todos": grava o estilo no tema para o tipo e tira o estilo próprio de cada bloco dele.
  onApplyStyleToAll?: (type: BlockType, style: BlockStyle) => void;
  // Formulário usado dentro de um bloco: esconde o que lá vira outro bloco (título, texto do botão).
  inBlock?: boolean;
};
