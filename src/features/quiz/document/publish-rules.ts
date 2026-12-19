import { interactiveOf, optionsOf, timerOf, videoOf } from "@/features/steps/interactive";
import { withColumns } from "@/features/steps/blocks/rules";
import type { Step } from "@/features/steps/schema";
import type { QuizDocument } from "./schema";

export type PublishIssue = { code: string; stepId?: string; message: string };

// Steps que encerram o quiz: resultado (simples ou em blocos), VSL ou timer (cujo botão leva ao checkout).
const FINAL_STEP_TYPES = new Set(["result", "blocks", "vsl", "offerTimer"]);

// Blocos encerra sem interativo (como hoje), com resultado, vídeo ou contador, ou com botão de checkout.
// Com opções, formulário ou carregamento e sem checkout, a pessoa ficaria parada.
function endsQuiz(step: QuizDocument["steps"][number]): boolean {
  if (step.type !== "blocks") return FINAL_STEP_TYPES.has(step.type);
  const kind = interactiveOf(step)?.kind;
  if (!kind || kind === "result" || kind === "video" || kind === "timer") return true;
  return step.blocks.some((b) => b.type === "button" && b.action.type === "checkout");
}

// Marcações do playbook no nome da etapa (docs/mcp-contrato.md): etapa copiada de outro funil
// só publica depois que alguém troca o conteúdo e tira a marcação.
const PLAYBOOK_MARKER = /\[(?:img:[^\]]*|trocar|sem equivalente:[^\]]*)\]/i;

// Olha todas as etapas, inclusive as ocultas, porque uma etapa oculta pode voltar.
function playbookMarkerIssues(doc: QuizDocument): PublishIssue[] {
  return doc.steps.flatMap((step, i) => {
    const marker = PLAYBOOK_MARKER.exec(step.name)?.[0];
    return marker ? [{ code: "playbook-marker", stepId: step.id, message: markerMessage(marker, i + 1) }] : [];
  });
}

function markerMessage(marker: string, position: number): string {
  const detail = marker.slice(1, -1).replace(/^[^:]*:?\s*/, "");
  const what = /^\[img/i.test(marker) ? `falta a imagem “${detail}”`
    : /^\[trocar/i.test(marker) ? "falta trocar o conteúdo copiado"
    : `falta adaptar “${detail}”, que o Anzol não copia`;
  return `Etapa ${position}: ${what}. Depois de resolver, apague ${marker} do nome da etapa.`;
}

// Regra por resposta precisa apontar para uma pergunta visível que vem antes, com opções que existem.
function blockRuleIssues(doc: QuizDocument): PublishIssue[] {
  const issues: PublishIssue[] = [];
  doc.steps.forEach((step, index) => {
    if (step.type !== "blocks" || step.hidden) return;
    for (const block of withColumns(step.blocks)) {
      const when = block.rules && "when" in block.rules ? block.rules.when : undefined;
      if (!when) continue;
      const at = doc.steps.findIndex((s) => s.id === when.stepId);
      const target = at >= 0 ? doc.steps[at] : undefined;
      const options = target && optionsOf(target);
      const ok = target && !target.hidden && at < index && options && when.optionIds.every((id) => options.options.some((o) => o.id === id));
      if (!ok) {
        issues.push({
          code: "block-rule-invalid",
          stepId: step.id,
          message: `Etapa ${index + 1}: um bloco aparece por uma resposta que não existe, está oculta ou vem depois. Troque a regra na aba Regras do bloco.`,
        });
      }
    }
  });
  return issues;
}

// Fotos de depoimento da etapa: a Prova social ou os blocos de depoimento.
function testimonialItems(step: Step) {
  if (step.type === "socialProof") return step.items;
  if (step.type === "blocks") return withColumns(step.blocks).flatMap((b) => (b.type === "testimonials" ? b.items : []));
  return [];
}

// Regras de negócio que só valem na publicação. O rascunho pode estar incompleto.
export function validateForPublish(doc: QuizDocument, now: Date = new Date()): PublishIssue[] {
  const issues: PublishIssue[] = [...playbookMarkerIssues(doc), ...blockRuleIssues(doc)];
  const visible = doc.steps.filter((s) => !s.hidden);
  if (visible.length === 0) {
    return [...issues, { code: "no-visible-steps", message: "O quiz precisa de ao menos um step visível" }];
  }

  const offers = new Map(doc.offers.map((o) => [o.id, o]));

  for (const step of visible) {
    for (const item of testimonialItems(step).filter((i) => !i.consentConfirmed)) {
      issues.push({
        code: "social-proof-consent",
        stepId: step.id,
        message: `Depoimento ${item.id} sem consentimento confirmado`,
      });
    }
    const timer = timerOf(step);
    if (timer) {
      const promo = offers.get(timer.offerId)?.promo;
      if (!promo) {
        issues.push({
          code: "offer-timer-without-expiry",
          stepId: step.id,
          message: "O timer precisa de uma oferta com promoção e data de expiração",
        });
      } else if (new Date(promo.expiresAt) <= now) {
        issues.push({
          code: "offer-timer-expired",
          stepId: step.id,
          message: "A promoção ligada ao timer já expirou",
        });
      }
    }
  }

  if (doc.settings.mode === "vsl") {
    if (!visible.some((s) => videoOf(s))) {
      issues.push({ code: "vsl-mode-without-vsl", message: "No modo só VSL, o quiz precisa de um step VSL visível" });
    }
    return issues;
  }

  const last = visible[visible.length - 1];
  if (!endsQuiz(last)) {
    issues.push({
      code: "invalid-final-step",
      stepId: last.id,
      message: "O último step visível precisa ser Resultado, Blocos, VSL ou Oferta com prazo",
    });
  }
  return issues;
}
