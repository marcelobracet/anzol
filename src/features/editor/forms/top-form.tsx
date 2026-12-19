"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { QuizDocument } from "@/features/quiz/document/schema";
import type { Preload, TopBlock, TopScope } from "@/features/quiz/document/top";
import { scopeCount } from "@/features/runtime/top-layout";
import type { Step } from "@/features/steps/schema";
import { CheckboxField, OptionalColorField, Section, SegmentedField, SelectField, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";

type Settings = QuizDocument["settings"];
type Props = { settings: Settings; steps: Step[]; onSettings: (settings: Settings) => void; cloudName?: string };

const LABELS: Record<TopBlock["type"], string> = { notice: "Barra de avisos", back: "Voltar e logo", progress: "Barra de progresso" };
const DEFAULT_TOP: TopBlock[] = [
  { type: "back", center: "auto" },
  { type: "progress", shape: "auto" },
];
const NEW_NOTICE: TopBlock = { type: "notice", enabled: true, messages: ["Frete grátis hoje"], showLogo: false, sticky: true, scope: { mode: "except", stepIds: [] } };

// Em quais etapas aparece. O editor grava "todas menos" por padrão: etapa nova já nasce com o elemento.
function ScopeField({ block, steps, onChange }: { block: TopBlock; steps: Step[]; onChange: (scope: TopScope) => void }) {
  const scope = block.scope ?? { mode: "except" as const, stepIds: [] };
  const ids = scope.mode === "all" ? [] : scope.stepIds;
  const toggle = (id: string, on: boolean) => {
    const mode = scope.mode === "all" ? "except" : scope.mode;
    onChange({ mode, stepIds: on ? [...ids, id] : ids.filter((x) => x !== id) });
  };
  return (
    <div className="grid gap-1.5">
      <SegmentedField
        label={`Aparece em ${scopeCount(block, steps)} de ${steps.length} etapas`}
        value={scope.mode === "only" ? "only" : "except"}
        options={[
          { value: "except", label: "Todas, menos as marcadas" },
          { value: "only", label: "Só nas marcadas" },
        ]}
        onChange={(mode) => onChange({ mode, stepIds: ids })}
      />
      <details className="rounded-md border p-2">
        <summary className="cursor-pointer text-xs font-medium">Escolher etapas</summary>
        <div className="mt-2 grid gap-1">
          {steps.map((s, i) => (
            <CheckboxField key={s.id} label={`${i + 1}. ${s.name}`} checked={ids.includes(s.id)} onChange={(on) => toggle(s.id, on)} />
          ))}
        </div>
      </details>
    </div>
  );
}

function TopItem({ block, steps, update }: { block: TopBlock; steps: Step[]; update: (b: TopBlock) => void }) {
  switch (block.type) {
    case "notice":
      return (
        <>
          <CheckboxField label="Ligada" checked={block.enabled} onChange={(enabled) => update({ ...block, enabled })} />
          {[0, 1].map((i) => (
            <TextField
              key={i}
              label={i === 0 ? "Texto" : "Segundo texto (alterna a cada 4 s)"}
              maxLength={80}
              value={block.messages[i]}
              onChange={(v) => {
                const next = [...block.messages];
                next[i] = v;
                const messages = next.filter((m, j) => j === 0 || m?.trim());
                update({ ...block, messages: messages.length ? messages : [""] });
              }}
            />
          ))}
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Nota (opcional)" placeholder="4,8" maxLength={8} value={block.rating} onChange={(rating) => update({ ...block, rating: rating.trim() || undefined })} />
            <div className="grid content-end gap-1.5">
              <CheckboxField label="Mostrar a logo" checked={block.showLogo} onChange={(showLogo) => update({ ...block, showLogo })} />
              <CheckboxField label="Presa ao rolar" checked={block.sticky} onChange={(sticky) => update({ ...block, sticky })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">A nota e os textos são afirmações públicas: confira antes de publicar.</p>
          <ScopeField block={block} steps={steps} onChange={(scope) => update({ ...block, scope })} />
        </>
      );
    case "back":
      return (
        <>
          <SegmentedField
            label="No meio"
            value={block.center}
            options={[
              { value: "auto", label: "Automático" },
              { value: "logo", label: "Logo" },
              { value: "section", label: "Seção" },
              { value: "none", label: "Nada" },
            ]}
            onChange={(center) => update({ ...block, center })}
          />
          <p className="text-xs text-muted-foreground">Automático mostra o nome da seção quando a etapa tem uma e, sem ela, a logo. O escopo esconde só o botão.</p>
          <ScopeField block={block} steps={steps} onChange={(scope) => update({ ...block, scope })} />
        </>
      );
    case "progress":
      return (
        <>
          <SegmentedField
            label="Formato"
            value={block.shape}
            options={[
              { value: "auto", label: "Automático" },
              { value: "continuous", label: "Contínua" },
              { value: "segments", label: "Por seção" },
            ]}
            onChange={(shape) => update({ ...block, shape })}
          />
          <p className="text-xs text-muted-foreground">Automático divide a barra quando alguma etapa tem seção. “Mostrar barra de progresso” desligado esconde em todas.</p>
          <ScopeField block={block} steps={steps} onChange={(scope) => update({ ...block, scope })} />
        </>
      );
  }
}

export function TopForm({ settings, steps, onSettings, cloudName }: Props) {
  const top = settings.top;
  const set = (next: TopBlock[] | undefined) => onSettings({ ...settings, top: next });
  const move = (i: number, by: -1 | 1) => {
    if (!top) return;
    const next = [...top];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    set(next);
  };
  const preload = settings.preload;
  const setPreload = (patch: Partial<Preload> | undefined) =>
    onSettings({ ...settings, preload: patch === undefined ? undefined : { enabled: true, animation: "pulse", ...preload, ...patch } });

  return (
    <>
      <Section title="Topo da página">
        <CheckboxField label="Personalizar o topo" checked={Boolean(top)} onChange={(on) => set(on ? DEFAULT_TOP : undefined)} />
        {!top && <p className="text-xs text-muted-foreground">Sem personalizar, o topo é o de sempre: voltar, logo e barra de progresso.</p>}
        {top && (
          <>
            {top.map((block, i) => (
              <details key={block.type} className="rounded-lg border p-2.5" open={block.type === "notice"}>
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                  <span className="flex-1">{LABELS[block.type]}</span>
                  <button type="button" aria-label="Subir" disabled={i === 0} onClick={(e) => (e.preventDefault(), move(i, -1))} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30">
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" aria-label="Descer" disabled={i === top.length - 1} onClick={(e) => (e.preventDefault(), move(i, 1))} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30">
                    <ArrowDown className="size-3.5" />
                  </button>
                </summary>
                <div className="mt-3 grid gap-3">
                  <TopItem block={block} steps={steps} update={(b) => set(top.map((x) => (x.type === b.type ? b : x)))} />
                  {block.type === "notice" && (
                    <button type="button" className="justify-self-start text-xs text-muted-foreground hover:text-destructive" onClick={() => set(top.filter((x) => x.type !== "notice"))}>
                      Tirar a barra de avisos
                    </button>
                  )}
                </div>
              </details>
            ))}
            {!top.some((b) => b.type === "notice") && (
              <button type="button" className="justify-self-start rounded-md border border-dashed px-2.5 py-1.5 text-xs hover:bg-muted" onClick={() => set([NEW_NOTICE, ...top])}>
                + Barra de avisos
              </button>
            )}
          </>
        )}
      </Section>

      <Section title="Preload">
        <CheckboxField label="Mostrar a logo enquanto a primeira tela carrega" checked={Boolean(preload?.enabled)} onChange={(enabled) => setPreload(enabled ? { enabled } : undefined)} />
        {preload?.enabled && (
          <>
            <OptionalColorField label="Fundo" value={preload.background} fallback="fundo do tema" onChange={(background) => setPreload({ background })} />
            <MediaField
              label="Logo (vazio: a do tema)"
              value={preload.logo}
              allowAnimated={false}
              sizing={false}
              cloudName={cloudName}
              onChange={(logo) => setPreload({ logo: logo?.kind === "image" ? logo : undefined })}
            />
            <TextField label="Nome embaixo da logo (opcional)" maxLength={40} value={preload.name} onChange={(name) => setPreload({ name: name.trim() ? name : undefined })} />
            <SelectField
              label="Animação"
              value={preload.animation}
              options={[
                { value: "pulse", label: "Pulsar" },
                { value: "spin", label: "Girar" },
                { value: "none", label: "Parada" },
              ]}
              onChange={(animation) => setPreload({ animation })}
            />
            <p className="text-xs text-muted-foreground">Nunca segura a página: some quando as imagens da primeira tela chegam ou em até 1,2 s.</p>
          </>
        )}
      </Section>
    </>
  );
}
