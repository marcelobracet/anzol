"use client";

import { useState } from "react";
import type { QuestionStep } from "@/features/steps/question/schema";
import { newId } from "@/features/steps/shared/primitives";
import { CheckboxField, control, ItemList, NumberField, Section, SegmentedField, SelectField, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";
import { errorAt } from "../document-ops";
import type { StepFormProps } from "./form-props";

type Option = QuestionStep["options"][number];

const MODES = [
  { value: "single", label: "Escolha única" },
  { value: "multi", label: "Múltipla" },
] as const;
const LAYOUTS = [
  { value: "list", label: "Lista" },
  { value: "grid", label: "Grade" },
  { value: "date", label: "Data" },
] as const;
const OPTION_STYLES = [
  { value: "card", label: "Cartão claro" },
  { value: "filled", label: "Cor primária" },
] as const;

// Emoji · Texto · Pontos: mesmas colunas no cabeçalho e em cada opção.
const OPTION_COLS = "grid grid-cols-[2.75rem_minmax(0,1fr)_3.75rem] gap-1.5";

export function QuestionForm({ step, onChange, issues, cloudName }: StepFormProps<QuestionStep>) {
  const set = (patch: Partial<QuestionStep>) => onChange({ ...step, ...patch });
  return (
    <div className="grid gap-4">
      <Section title="Conteúdo">
        <TextField label="Selo (opcional)" hint="Ex.: TESTE GRATUITO. Bom para a primeira tela." value={step.badge} onChange={(v) => set({ badge: v || undefined })} />
        <TextField label="Pergunta" hint="==trecho== fica na cor de destaque" value={step.title} onChange={(title) => set({ title })} error={errorAt(issues, "title")} />
        <TextField label="Subtítulo" hint="**negrito** permitido" value={step.subtitle} onChange={(v) => set({ subtitle: v || undefined })} />
        <MediaField label="Imagem acima das opções (opcional)" value={step.media} cloudName={cloudName} onChange={(media) => set({ media })} />
        {step.media && (
          <TextField label="Legenda da imagem" value={step.mediaCaption} onChange={(v) => set({ mediaCaption: v || undefined })} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Rótulo das opções" placeholder="Você é:" value={step.prompt} onChange={(v) => set({ prompt: v || undefined })} />
          <TextField label="Rodapé" placeholder="⏱ Leva 2 minutos" value={step.footnote} onChange={(v) => set({ footnote: v || undefined })} />
        </div>
      </Section>

      <AnswersSection value={step} set={set} issues={issues} cloudName={cloudName} withCtaLabel />
    </div>
  );
}

// Campos das opções, iguais na Pergunta e no bloco Opções. No bloco, o texto do botão mora no bloco Botão.
type Answers = Pick<QuestionStep, "optionStyle" | "layout" | "date" | "options"> & {
  selection: { mode: "single"; autoAdvance: boolean } | { mode: "multi"; min: number; max?: number; ctaLabel?: string };
};

export function AnswersSection<T extends Answers>({
  value: step,
  set: rawSet,
  issues,
  cloudName,
  withCtaLabel = false,
}: {
  value: T;
  set: (patch: Partial<T>) => void;
  issues?: StepFormProps["issues"];
  cloudName?: string;
  withCtaLabel?: boolean;
}) {
  const set = (patch: Partial<Answers>) => rawSet(patch as Partial<T>);
  const { selection } = step;
  return (
      <Section title="Respostas">
        <SegmentedField
          label="Tipo de resposta"
          value={selection.mode}
          options={MODES}
          onChange={(mode) => {
            if (mode === selection.mode) return;
            set({ selection: mode === "single" ? { mode, autoAdvance: true } : withCtaLabel ? { mode, min: 1, ctaLabel: "Continuar" } : { mode, min: 1 } });
          }}
        />
        {selection.mode === "single" ? (
          <CheckboxField
            label="Avançar ao escolher"
            checked={selection.autoAdvance}
            onChange={(autoAdvance) => set({ selection: { ...selection, autoAdvance } })}
          />
        ) : (
          <div className={`grid gap-3 ${withCtaLabel ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]" : "grid-cols-2"}`}>
            <NumberField label="Mínimo" min={1} value={selection.min} onChange={(min) => set({ selection: { ...selection, min: min ?? 1 } })} />
            <NumberField label="Máximo" min={1} value={selection.max} onChange={(max) => set({ selection: { ...selection, max } })} />
            {withCtaLabel && (
              <TextField
                label="Texto do botão"
                value={selection.ctaLabel}
                onChange={(ctaLabel) => set({ selection: { ...selection, ctaLabel } })}
                error={errorAt(issues, "selection", "ctaLabel")}
              />
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Layout"
            value={step.layout}
            options={LAYOUTS}
            onChange={(layout) =>
              set(
                layout === "date"
                  ? {
                      layout,
                      selection: { mode: "single", autoAdvance: false },
                      date: step.date ?? { dayLabel: "Dia", monthLabel: "Mês", yearLabel: "Ano", yearFrom: 1940, yearTo: new Date().getFullYear() - 18 },
                    }
                  : { layout },
              )
            }
          />
          {step.layout !== "date" && (
            <SelectField label="Estilo" value={step.optionStyle} options={OPTION_STYLES} onChange={(optionStyle) => set({ optionStyle })} />
          )}
        </div>
        {step.layout === "date" && step.date && (
          <>
            <DateForm date={step.date} onChange={(date) => set({ date })} />
            <p className="text-xs text-muted-foreground">As opções abaixo são os meses: só o mês vira resposta (tags e pontos).</p>
          </>
        )}
        <div className={`${OPTION_COLS} px-7 text-[11px] font-medium text-muted-foreground`} aria-hidden>
          <span>Emoji</span>
          <span>Texto da opção</span>
          <span>Pontos</span>
        </div>
        <ItemList<Option>
          compact
          items={step.options}
          onChange={(options) => set({ options })}
          min={2}
          max={12}
          addLabel="Opção"
          create={() => ({ id: newId(), label: "Nova opção", score: 0, tags: [] })}
          render={(option, update, i) => (
            <OptionRow option={option} update={update} error={errorAt(issues, "options", i, "label")} cloudName={cloudName} />
          )}
        />
      </Section>
  );
}

// Uma opção numa linha: emoji, texto e pontos; tags e imagem ficam em "mais".
function OptionRow({ option, update, error, cloudName }: { option: Option; update: (o: Option) => void; error?: string; cloudName?: string }) {
  const [more, setMore] = useState(option.tags.length > 0 || !!option.image);
  return (
    <div className="grid gap-1.5">
      <div className={OPTION_COLS}>
        <input
          aria-label="Emoji"
          maxLength={8}
          className={`${control} text-center`}
          value={option.emoji ?? ""}
          onChange={(e) => update({ ...option, emoji: e.target.value || undefined })}
        />
        <input
          aria-label="Texto da opção"
          aria-invalid={Boolean(error)}
          maxLength={500}
          className={control}
          value={option.label}
          onChange={(e) => update({ ...option, label: e.target.value })}
        />
        <input
          aria-label="Pontos"
          type="number"
          step={1}
          className={control}
          value={option.score}
          onChange={(e) => update({ ...option, score: e.target.value === "" ? 0 : Number(e.target.value) })}
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <button
        type="button"
        className="justify-self-start text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={more}
        onClick={() => setMore((m) => !m)}
      >
        {more ? "menos" : "mais: tags e imagem"}
      </button>
      {more && (
        <div className="grid gap-2 pb-1">
          <TextField
            label="Tags"
            hint="Separadas por vírgula"
            value={option.tags.join(", ")}
            onChange={(v) => update({ ...option, tags: v.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5) })}
          />
          <MediaField
            label="Imagem (opcional)"
            value={option.image}
            allowAnimated={false}
            cloudName={cloudName}
            onChange={(image) => update({ ...option, image: image?.kind === "image" ? image : undefined })}
          />
        </div>
      )}
    </div>
  );
}

type DateValue = NonNullable<QuestionStep["date"]>;

function DateForm({ date, onChange }: { date: DateValue; onChange: (d: DateValue) => void }) {
  const set = (patch: Partial<DateValue>) => onChange({ ...date, ...patch });
  return (
    <div className="grid grid-cols-3 gap-2">
      <TextField label="Rótulo dia" value={date.dayLabel} onChange={(dayLabel) => set({ dayLabel })} />
      <TextField label="Rótulo mês" value={date.monthLabel} onChange={(monthLabel) => set({ monthLabel })} />
      <TextField label="Rótulo ano" value={date.yearLabel} onChange={(yearLabel) => set({ yearLabel })} />
      <NumberField label="Ano de" value={date.yearFrom} onChange={(v) => set({ yearFrom: v ?? date.yearFrom })} />
      <NumberField label="Ano até" value={date.yearTo} onChange={(v) => set({ yearTo: v ?? date.yearTo })} />
      <TextField label="Texto vazio" value={date.placeholder} onChange={(v) => set({ placeholder: v || undefined })} />
    </div>
  );
}
