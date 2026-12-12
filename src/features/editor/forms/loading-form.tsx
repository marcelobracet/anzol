"use client";

import type { LoadingStep } from "@/features/steps/loading/schema";
import { ItemList, NumberField, SelectField, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";
import { errorAt } from "../document-ops";
import type { StepFormProps } from "./form-props";

type Message = LoadingStep["messages"][number];

const INDICATORS = [
  { value: "bar", label: "Barra" },
  { value: "circle", label: "Circular" },
  { value: "percent", label: "Só porcentagem" },
  { value: "spinner", label: "Spinner" },
] as const;

export function LoadingForm({ step, onChange, issues, cloudName }: StepFormProps<LoadingStep>) {
  const set = (patch: Partial<LoadingStep>) => onChange({ ...step, ...patch });
  return (
    <div className="grid gap-4">
      <MediaField
        label="Imagem ou GIF (acima do título)"
        value={step.media}
        cloudName={cloudName}
        onChange={(media) => set({ media: media?.kind === "image" || media?.kind === "animated" ? media : undefined })}
      />
      <TextField label="Título" value={step.title} onChange={(title) => set({ title })} error={errorAt(issues, "title")} />
      <SelectField label="Estilo do indicador" value={step.indicator} options={INDICATORS} onChange={(indicator) => set({ indicator })} />
      <h3 className="text-sm font-semibold">Mensagens</h3>
      <ItemList<Message>
        items={step.messages}
        onChange={(messages) => set({ messages })}
        min={1}
        max={10}
        addLabel="Mensagem"
        create={() => ({ text: "Nova mensagem", durationMs: 1500 })}
        render={(message, update, i) => (
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <TextField label="Texto" value={message.text} onChange={(text) => update({ ...message, text })} error={errorAt(issues, "messages", i, "text")} />
            <NumberField
              label="Duração (ms)"
              min={300}
              max={10000}
              step={100}
              value={message.durationMs}
              onChange={(durationMs) => update({ ...message, durationMs: durationMs ?? 300 })}
              error={errorAt(issues, "messages", i, "durationMs")}
            />
          </div>
        )}
      />
    </div>
  );
}
