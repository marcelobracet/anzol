"use client";

import type { ComponentType } from "react";
import type { Step, StepType } from "@/features/steps/schema";
import { NumberField, OptionalColorField, SegmentedField, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";
import { errorAt, STEP_TYPE_LABELS } from "../document-ops";
import { REVIEW_LABELS, STEP_TYPE_ICONS } from "../components/step-list";
import type { StepFormProps } from "./form-props";
import { BlocksForm } from "./blocks-form";
import { InfoForm } from "./info-form";
import { LeadFormForm } from "./lead-form-form";
import { LoadingForm } from "./loading-form";
import { OfferTimerForm } from "./offer-timer-form";
import { QuestionForm } from "./question-form";
import { ResultForm } from "./result-form";
import { SocialProofForm } from "./social-proof-form";
import { VslForm } from "./vsl-form";

const FORMS: { [T in StepType]: ComponentType<StepFormProps<Extract<Step, { type: T }>>> } = {
  question: QuestionForm,
  info: InfoForm,
  loading: LoadingForm,
  result: ResultForm,
  vsl: VslForm,
  offerTimer: OfferTimerForm,
  leadForm: LeadFormForm,
  socialProof: SocialProofForm,
  blocks: BlocksForm,
};

export function StepForm(props: StepFormProps) {
  const { step, onChange, issues } = props;
  const Form = FORMS[step.type] as ComponentType<StepFormProps>;
  const Icon = STEP_TYPE_ICONS[step.type];
  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{STEP_TYPE_LABELS[step.type]}</p>
          <h2 className="truncate font-heading font-bold">{step.name}</h2>
        </div>
      </header>
      <TextField
        label="Nome interno"
        hint="Aparece no Studio e no funil"
        maxLength={80}
        value={step.name}
        onChange={(name) => onChange({ ...step, name })}
        error={errorAt(issues, "name")}
      />
      <ReviewField step={step} onChange={onChange} />
      <TextField
        label="Seção (opcional)"
        hint="Vale desta etapa até a próxima com outro nome. Aparece no topo e divide a barra de progresso."
        maxLength={40}
        value={step.section}
        onChange={(section) => onChange({ ...step, section: section.trim() ? section : undefined })}
      />
      <Form {...props} />
      {step.type !== "vsl" && <StepBackgroundForm {...props} />}
    </div>
  );
}

// Fundo só desta etapa (cor e/ou imagem). Vazio = segue o fundo do tema.
function StepBackgroundForm({ step, onChange, cloudName }: StepFormProps) {
  const bg = step.background ?? { imageOverlay: 30 };
  const set = (patch: Partial<typeof bg>) => {
    const next = { ...bg, ...patch };
    onChange({ ...step, background: next.color || next.image ? next : undefined });
  };
  return (
    <details className="group rounded-lg border bg-background p-3" open={!!step.background}>
      <summary className="cursor-pointer text-sm font-semibold">Fundo desta etapa</summary>
      <div className="mt-3 grid gap-3">
        <p className="text-xs text-muted-foreground">Só nesta tela. Sem nada aqui, a etapa usa o fundo do tema.</p>
        <OptionalColorField label="Cor de fundo" value={bg.color} fallback="fundo do tema" onChange={(color) => set({ color })} />
        <MediaField
          label="Imagem de fundo"
          value={bg.image}
          allowAnimated={false}
          sizing={false}
          cloudName={cloudName}
          onChange={(image) => set({ image: image?.kind === "image" ? image : undefined })}
        />
        {bg.image && (
          <NumberField
            label="Véu sobre a imagem (0 a 90%)"
            hint="Uma camada da cor de fundo por cima da imagem, para o texto continuar legível."
            min={0}
            max={90}
            step={5}
            value={bg.imageOverlay}
            onChange={(v) => set({ imageOverlay: Math.min(90, Math.max(0, Math.round(v ?? 0))) })}
          />
        )}
      </div>
    </details>
  );
}

// Estado da etapa para a equipe: pronta ou com algo a resolver (com uma nota curta do quê).
function ReviewField({ step, onChange }: Pick<StepFormProps, "step" | "onChange">) {
  const state = step.review?.state ?? "none";
  return (
    <div className="grid gap-2 rounded-lg border bg-background p-3">
      <SegmentedField
        label="Estado da etapa"
        value={state}
        options={[
          { value: "none", label: REVIEW_LABELS.none },
          { value: "attention", label: REVIEW_LABELS.attention },
          { value: "ok", label: REVIEW_LABELS.ok },
        ]}
        onChange={(next) => onChange({ ...step, review: next === "none" ? undefined : { state: next, ...(next === "attention" && step.review?.note ? { note: step.review.note } : {}) } })}
      />
      {state === "attention" && (
        <TextField
          label="O que falta"
          maxLength={200}
          placeholder="Ex.: trocar a foto, revisar o texto"
          value={step.review?.note}
          onChange={(note) => onChange({ ...step, review: { state: "attention", ...(note.trim() ? { note } : {}) } })}
        />
      )}
      <p className="text-xs text-muted-foreground">Só a equipe vê. A página publicada não muda.</p>
    </div>
  );
}

