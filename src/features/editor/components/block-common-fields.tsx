"use client";

import { useState } from "react";
import type { Block } from "@/features/steps/blocks/schema";
import { BLOCK_ALIGNS, BLOCK_ANIMATIONS, BLOCK_SHADOWS, type BlockRules, type BlockStyle } from "@/features/steps/blocks/style";
import { CheckboxField, NumberField, OptionalColorField, Section, SegmentedField, SelectField } from "./fields";

// Pergunta que pode servir de regra: etapa antiga ou de blocos com Opções.
export type RuleQuestion = { id: string; name: string; options: { id: string; label: string }[] };

// Remove chaves vazias para o documento não carregar estilo à toa.
const clean = <T extends object>(value: T): T | undefined => {
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
};
const clampInt = (n: number | undefined, min: number, max: number) => (n === undefined ? undefined : Math.min(max, Math.max(min, Math.round(n))));

const SHADOW_LABELS: Record<(typeof BLOCK_SHADOWS)[number], string> = { none: "Sem", sm: "Leve", md: "Média", lg: "Forte" };
const ANIMATION_LABELS: Record<(typeof BLOCK_ANIMATIONS)[number], string> = {
  none: "Nenhuma",
  appear: "Aparecer",
  pulse: "Pulsar",
  glow: "Brilho",
  shake: "Tremer",
  bounce: "Pular",
};

// Copiar e colar estilo valem para a sessão do editor.
let copied: BlockStyle | undefined;

type BoxProps = {
  block: Block;
  style: BlockStyle | undefined;
  onChange: (style: BlockStyle | undefined) => void;
  // "Usar em todos": grava no tema o estilo deste bloco para o tipo inteiro.
  onApplyToAll?: () => void;
};

// Caixa do bloco: fundo, tamanho, cantos, borda, sombra, posição e animação. As ações do fim valem para qualquer bloco.
export function BoxStyleFields({ block, style, onChange, onApplyToAll }: BoxProps) {
  const s = style ?? {};
  const set = (patch: Partial<BlockStyle>) => onChange(clean({ ...s, ...patch }));
  const isMedia = block.type === "media";
  const isButton = block.type === "button";
  return (
    <Section title="Caixa do bloco">
      <OptionalColorField label="Fundo" value={s.background === "tema" ? undefined : s.background} fallback="do tema" onChange={(background) => set({ background })} />
      {isButton && (
        <>
          <OptionalColorField label="Fundo ao tocar" value={s.pressedBackground === "tema" ? undefined : s.pressedBackground} fallback="o mesmo" onChange={(pressedBackground) => set({ pressedBackground })} />
          <OptionalColorField label="Fundo desativado" value={s.disabledBackground === "tema" ? undefined : s.disabledBackground} fallback="o mesmo, apagado" onChange={(disabledBackground) => set({ disabledBackground })} />
        </>
      )}
      {!isMedia && (
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Largura (%)" value={s.width} min={20} max={100} onChange={(width) => set({ width: clampInt(width, 20, 100) })} />
          <NumberField label="Altura mín. (px)" value={s.minHeight} min={24} max={400} onChange={(minHeight) => set({ minHeight: clampInt(minHeight, 24, 400) })} />
        </div>
      )}
      {!isMedia && (
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="Cantos (px)" value={s.radius} min={0} max={64} onChange={(radius) => set({ radius: clampInt(radius, 0, 64) })} />
          <NumberField
            label="Borda (px)"
            value={s.border?.width}
            min={0}
            max={8}
            onChange={(width) => set({ border: width === undefined ? undefined : { width: clampInt(width, 0, 8)!, color: s.border?.color ?? "tema" } })}
          />
          {s.border && s.border.width > 0 && (
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Cor da borda</span>
              <input
                type="color"
                aria-label="Cor da borda"
                value={s.border.color === "tema" ? "#18181b" : s.border.color}
                onChange={(e) => set({ border: { width: s.border!.width, color: e.target.value.toUpperCase() } })}
                className="h-8 w-10 rounded border"
              />
            </label>
          )}
        </div>
      )}
      <SegmentedField label="Sombra" value={s.shadow ?? "none"} options={BLOCK_SHADOWS.map((v) => ({ value: v, label: SHADOW_LABELS[v] }))} onChange={(shadow) => set({ shadow: shadow === "none" ? undefined : shadow })} />
      <SelectField label="Animação" value={s.animation ?? "none"} options={BLOCK_ANIMATIONS.map((v) => ({ value: v, label: ANIMATION_LABELS[v] }))} onChange={(animation) => set({ animation: animation === "none" ? undefined : animation })} />
      <div className="flex flex-wrap gap-1.5 pt-1">
        <button type="button" className="rounded-md border px-2.5 py-1 text-xs hover:bg-muted" onClick={() => (copied = style ? structuredClone(style) : undefined)}>
          Copiar estilo
        </button>
        <button
          type="button"
          className="rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
          onClick={() => {
            if (!copied) return;
            // Cola só o que este tipo aceita: na mídia, cantos, borda e posição ficam na raiz.
            const next: BlockStyle = { ...copied };
            if (isMedia) {
              delete next.radius;
              delete next.border;
              delete next.position;
            }
            onChange(clean(next));
          }}
        >
          Colar estilo
        </button>
        <button type="button" className="rounded-md border px-2.5 py-1 text-xs hover:bg-muted" onClick={() => onChange(undefined)}>
          Voltar ao tema
        </button>
        {onApplyToAll && (
          <button type="button" className="rounded-md border px-2.5 py-1 text-xs hover:bg-muted" onClick={onApplyToAll}>
            Usar em todos deste tipo
          </button>
        )}
      </div>
    </Section>
  );
}

const PLACES = [
  { value: "fluxo", label: "Na ordem" },
  { value: "inicio", label: "No começo" },
  { value: "fim", label: "No fim" },
  { value: "rodape", label: "Presa embaixo" },
] as const;
type Place = (typeof PLACES)[number]["value"];
const PLACE_HINTS: Record<Place, string> = {
  fluxo: "Fica onde está na lista de blocos.",
  inicio: "Sobe para o topo da etapa, antes dos outros blocos.",
  fim: "Desce para o fim da etapa, com o espaço livre em cima. Rola junto com a página.",
  rodape: "Gruda no rodapé da tela enquanto a pessoa rola, como o botão Continuar.",
};
const ALIGN_LABELS: Record<(typeof BLOCK_ALIGNS)[number], string> = { stretch: "Largura toda", start: "Esquerda", center: "Centro", end: "Direita" };

// Onde o bloco fica: na etapa (começo, ordem, fim, preso embaixo) e na linha (esquerda, centro, direita, largura toda).
export function PlacementFields({ style, onChange }: { style: BlockStyle | undefined; onChange: (style: BlockStyle | undefined) => void }) {
  const s = style ?? {};
  const set = (patch: Partial<BlockStyle>) => onChange(clean({ ...s, ...patch }));
  const mode = s.position?.mode;
  const place: Place = mode === "inicio" || mode === "fim" || mode === "rodape" ? mode : "fluxo";
  return (
    <Section title="Posição">
      <SegmentedField label="Na etapa" value={place} options={[...PLACES]} onChange={(next) => set({ position: next === "fluxo" ? undefined : { mode: next } })} />
      <p className="-mt-1 text-xs text-muted-foreground">{PLACE_HINTS[place]}</p>
      <SegmentedField
        label="Na linha"
        value={s.alignSelf ?? "auto"}
        options={[{ value: "auto", label: "Padrão" }, ...BLOCK_ALIGNS.map((v) => ({ value: v, label: ALIGN_LABELS[v] }))]}
        onChange={(next) => set({ alignSelf: next === "auto" ? undefined : next })}
      />
      {s.alignSelf && s.alignSelf !== "stretch" && s.width === undefined && <p className="-mt-1 text-xs text-muted-foreground">O bloco encolhe até o conteúdo. Para outra largura, use Largura em Caixa do bloco.</p>}
    </Section>
  );
}

type RulesProps = {
  rules: BlockRules | undefined;
  onChange: (rules: BlockRules | undefined) => void;
  // Só perguntas anteriores à etapa.
  questions: RuleQuestion[];
  // Bloco interativo não some por resposta.
  allowAnswerRule: boolean;
};

export function RulesFields({ rules, onChange, questions, allowAnswerRule }: RulesProps) {
  const r = rules ?? {};
  const set = (patch: Partial<BlockRules>) => onChange(clean({ ...r, ...patch }));
  // A pergunta escolhida só vai para o documento junto com a primeira opção (o schema pede ao menos uma).
  const [pending, setPending] = useState<string | undefined>(undefined);
  const stepId = r.when?.stepId ?? pending;
  const question = questions.find((q) => q.id === stepId);
  const toggle = (optionId: string, on: boolean) => {
    if (!stepId) return;
    const current = r.when?.optionIds ?? [];
    const optionIds = on ? [...current, optionId] : current.filter((id) => id !== optionId);
    if (!optionIds.length) setPending(stepId);
    set({ when: optionIds.length ? { stepId, optionIds } : undefined });
  };
  return (
    <Section title="Quando aparece">
      {allowAnswerRule && (
        <>
          <SelectField
            label="Só para quem respondeu"
            value={stepId ?? ""}
            options={[{ value: "", label: "Todos veem" }, ...questions.map((q) => ({ value: q.id, label: q.name }))]}
            onChange={(next) => {
              setPending(next || undefined);
              set({ when: undefined });
            }}
          />
          {question && (
            <div className="grid gap-1 rounded-md border p-2.5">
              <span className="text-xs text-muted-foreground">Aparece se marcou qualquer uma:</span>
              {question.options.map((o) => (
                <CheckboxField key={o.id} label={o.label} checked={r.when?.optionIds.includes(o.id) ?? false} onChange={(on) => toggle(o.id, on)} />
              ))}
              {!r.when && <span className="text-xs text-warning">Escolha ao menos uma opção para a regra valer.</span>}
            </div>
          )}
        </>
      )}
      <NumberField label="Aparece depois de (segundos)" value={r.delaySec} min={0} max={120} onChange={(delaySec) => set({ delaySec: clampInt(delaySec, 0, 120) || undefined })} />
    </Section>
  );
}
