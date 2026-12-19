"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, Copy, Trash2 } from "lucide-react";
import { createContext, useContext, useId, useState } from "react";
import { ICONS } from "@/features/steps/blocks/blocks-view";
import { countWithColumns, DRAG_NEW, MAX_BLOCKS } from "@/features/steps/blocks/ops";
import { BLOCK_ICONS, COLUMN_BLOCK_TYPES, type Block, type BlockIcon, type BlocksStep, type BlockType, type ColumnBlock } from "@/features/steps/blocks/schema";
import { BLOCK_TEMPLATES, needsOffer, newBlock, templateBlocks, withOffer, type BlockTemplate } from "@/features/steps/blocks/templates";
import { videoAsStep } from "@/features/steps/blocks/video-block-view";
import { newId } from "@/features/steps/shared/primitives";
import type { Step } from "@/features/steps/schema";
import type { BlockStyle } from "@/features/steps/blocks/style";
import { BoxStyleFields, PlacementFields, RulesFields } from "../components/block-common-fields";
import { SpacingFields } from "../components/spacing-fields";
import { BlockTypeIcon } from "../components/block-icons";
import { CheckboxField, ItemList, NumberField, SegmentedField, SelectField, SortableItem, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";
import { VoiceNoteField } from "../components/voice-note-field";
import { ImageStyleFields, MediaVariantsFields, TextStyleFields, TextVariantsFields } from "../components/block-style-fields";
import { RichTextEditor } from "../components/rich-text-editor";
import { AnswersSection } from "./question-form";
import { LeadFieldsEditor } from "./lead-form-form";
import { optionsOf, videoCore } from "@/features/steps/interactive";
import { ResultForm } from "./result-form";
import { SocialProofForm } from "./social-proof-form";
import { VslForm } from "./vsl-form";
import { INTERACTIVE_BLOCK_TYPES } from "@/features/steps/blocks/schema";
import type { RuleQuestion } from "../components/block-common-fields";
import { errorAt, freshBlock } from "../document-ops";
import type { StepFormProps } from "./form-props";
import { RICH_TEXT_HINT } from "./info-form";

const BLOCK_LABELS: Record<BlockType, string> = {
  title: "Título",
  text: "Parágrafo",
  card: "Card com ícone",
  answerCard: "Card por resposta",
  quote: "Depoimento",
  timeline: "Linha do tempo",
  media: "Imagem ou GIF",
  voiceNote: "Áudio do WhatsApp",
  button: "Botão",
  badge: "Selo",
  options: "Opções",
  percentages: "Porcentagens",
  leadForm: "Formulário",
  loading: "Carregamento",
  timer: "Contador",
  video: "Vídeo",
  result: "Resultado",
  testimonials: "Fotos de depoimento",
  spacer: "Espaço",
  divider: "Divisor",
  columns: "Colunas",
};
const BLOCK_TYPES = Object.keys(BLOCK_LABELS) as BlockType[];
const newBlockVoice = () => (newBlock("voiceNote") as Extract<Block, { type: "voiceNote" }>).voiceNote;

type QuestionStep = RuleQuestion;

function summary(block: Block): string {
  switch (block.type) {
    case "title":
      return block.text;
    case "text":
      return block.body;
    case "card":
      return block.title;
    case "answerCard":
      return block.fallback.title;
    case "quote":
      return block.text;
    case "timeline":
      return block.items.join(" · ");
    case "media":
      return block.caption ?? (block.media || block.externalImage ? "Imagem" : "Sem imagem");
    case "voiceNote":
      return block.voiceNote.audio ? block.voiceNote.senderName : "Sem áudio";
    case "button":
      return `${block.label ?? "Continuar"} · ${block.action.type === "checkout" ? "checkout" : "avança"}`;
    case "badge":
      return block.text ?? (block.image ? "Imagem" : "Vazio");
    case "options":
      return block.options.map((o) => o.label).join(" · ");
    case "percentages":
      return block.items.map((i) => `${i.label} ${i.value}%`).join(" · ");
    case "leadForm":
      return (["name", "email", "phone"] as const).filter((k) => block.fields[k].enabled).map((k) => block.fields[k].label).join(" · ");
    case "loading":
      return block.messages.map((m) => m.text).join(" · ");
    case "timer":
      return block.title ?? block.expiredText;
    case "video":
      return block.video ? `Vídeo · ${block.cta.label}` : "Sem vídeo";
    case "result":
      return [block.fallback.title, ...block.variants.map((v) => v.title)].join(" · ");
    case "testimonials":
      return block.items.length ? `${block.items.length} foto(s)` : "Sem foto";
    case "spacer":
      return `${block.height} px`;
    case "divider":
      return `Linha ${block.thickness} px`;
    case "columns":
      return block.columns.map((c) => c.map((b) => BLOCK_LABELS[b.type]).join(" + ") || "vazia").join(" | ");
  }
}

function IconPicker({ value, onChange }: { value: BlockIcon; onChange: (icon: BlockIcon) => void }) {
  return (
    <div className="grid gap-1 text-sm">
      <span className="font-medium">Ícone</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ícone">
        {BLOCK_ICONS.map((name) => {
          const Icon = ICONS[name];
          const on = name === value;
          return (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={name}
              onClick={() => onChange(name)}
              className={`flex size-9 items-center justify-center rounded-md border ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Icon className="size-4" aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AnswerCardFields({ block, update, questions }: { block: Extract<Block, { type: "answerCard" }>; update: (b: Block) => void; questions: QuestionStep[] }) {
  const question = questions.find((q) => q.id === block.questionId);
  const setOption = (optionId: string, patch: { title?: string; body?: string }) => {
    const current = block.byOption.find((v) => v.optionId === optionId) ?? { optionId, title: "" };
    const next = { ...current, ...patch };
    const rest = block.byOption.filter((v) => v.optionId !== optionId);
    // Opção sem título não tem versão própria: usa o padrão.
    update({ ...block, byOption: next.title.trim() ? [...rest, next] : rest });
  };
  return (
    <>
      <IconPicker value={block.icon} onChange={(icon) => update({ ...block, icon })} />
      <SelectField
        label="Muda conforme a pergunta"
        value={block.questionId ?? ""}
        options={[{ value: "", label: "Escolha uma pergunta" }, ...questions.map((q) => ({ value: q.id, label: q.name }))]}
        onChange={(questionId) => update({ ...block, questionId: questionId || undefined, byOption: [] })}
      />
      {question?.options.map((option) => {
        const v = block.byOption.find((x) => x.optionId === option.id);
        return (
          <fieldset key={option.id} className="grid gap-2 rounded-md border p-2.5">
            <legend className="px-1 text-xs font-semibold">Quem respondeu “{option.label}”</legend>
            <TextField label="Título" value={v?.title} placeholder={block.fallback.title} onChange={(title) => setOption(option.id, { title })} />
            <TextField label="Texto" multiline maxLength={5000} value={v?.body} onChange={(body) => setOption(option.id, { body: body || undefined })} />
          </fieldset>
        );
      })}
      <fieldset className="grid gap-2 rounded-md border border-dashed p-2.5">
        <legend className="px-1 text-xs font-semibold">Padrão (sem resposta ou opção sem texto)</legend>
        <TextField label="Título" value={block.fallback.title} onChange={(title) => update({ ...block, fallback: { ...block.fallback, title } })} />
        <TextField
          label="Texto"
          multiline
          maxLength={5000}
          value={block.fallback.body}
          onChange={(body) => update({ ...block, fallback: { ...block.fallback, body: body || undefined } })}
        />
      </fieldset>
    </>
  );
}

type FieldsProps = { block: Block; update: (b: Block) => void; questions: QuestionStep[]; cloudName?: string; quizId?: string; steps: Step[]; stepId: string; offers: StepFormProps["offers"]; total?: number };

function BlockFields({ block, update, questions, cloudName, quizId, steps, stepId, offers, total }: FieldsProps) {
  switch (block.type) {
    case "title":
      return (
        <>
          <RichTextEditor label="Título" rows={2} maxLength={500} hint="==trecho== fica na cor de destaque" value={block.text} steps={steps} stepId={stepId} onChange={(text) => update({ ...block, text })} />
          <TextVariantsFields noun="Título" variants={block.variants} questions={questions} onChange={(variants) => update({ ...block, variants })} />
        </>
      );
    case "text":
      return (
        <>
          <RichTextEditor label="Texto" value={block.body} steps={steps} stepId={stepId} hint={RICH_TEXT_HINT} onChange={(body) => update({ ...block, body })} />
          <TextVariantsFields noun="Texto" variants={block.variants} questions={questions} onChange={(variants) => update({ ...block, variants })} />
        </>
      );
    case "card":
      return (
        <>
          <IconPicker value={block.icon} onChange={(icon) => update({ ...block, icon })} />
          <TextField label="Título" value={block.title} onChange={(title) => update({ ...block, title })} />
          <TextField label="Texto" multiline maxLength={5000} value={block.body} onChange={(body) => update({ ...block, body: body || undefined })} />
        </>
      );
    case "answerCard":
      return <AnswerCardFields block={block} update={update} questions={questions} />;
    case "quote":
      return (
        <>
          <TextField label="Depoimento" multiline value={block.text} onChange={(text) => update({ ...block, text })} />
          <TextField label="Quem disse" value={block.author} onChange={(author) => update({ ...block, author: author || undefined })} />
        </>
      );
    case "timeline":
      return (
        <TextField
          label="Marcos (um por linha)"
          multiline
          maxLength={4000}
          value={block.items.join("\n")}
          onChange={(text) => {
            const items = text.split("\n").slice(0, 8);
            update({ ...block, items: items.length ? items : [""] });
          }}
        />
      );
    case "media":
      return (
        <>
          <MediaField label="Imagem ou GIF" value={block.media} cloudName={cloudName} onChange={(media) => update({ ...block, media })} />
          {block.externalImage && !block.media && (
            <div className="grid gap-2 rounded-md border p-2.5">
              <p className="text-xs text-muted-foreground">Imagem por link, vinda da etapa Informação. Envie uma imagem acima para trocar.</p>
              <TextField label="Texto alternativo" maxLength={200} value={block.externalImage.alt} onChange={(alt) => update({ ...block, externalImage: { ...block.externalImage!, alt: alt || undefined } })} />
              <button type="button" className="justify-self-start text-xs text-destructive underline" onClick={() => update({ ...block, externalImage: undefined })}>
                Tirar a imagem por link
              </button>
            </div>
          )}
          <TextField label="Legenda" value={block.caption} onChange={(caption) => update({ ...block, caption: caption || undefined })} />
          <MediaVariantsFields block={block} onChange={update} questions={questions} cloudName={cloudName} />
        </>
      );
    case "voiceNote":
      // Remover dentro do campo volta ao padrão; para tirar o bloco, use a lixeira.
      return <VoiceNoteField value={block.voiceNote} quizId={quizId} onChange={(voiceNote) => update({ ...block, voiceNote: voiceNote ?? newBlockVoice() })} />;
    case "button":
      return (
        <>
          <TextField label="Texto" placeholder="Continuar" value={block.label} onChange={(label) => update({ ...block, label: label || undefined })} />
          <SegmentedField
            label="Ao tocar"
            value={block.action.type}
            options={[{ value: "advance", label: "Avança" }, ...(offers.length ? [{ value: "checkout" as const, label: "Abre o checkout" }] : [])]}
            onChange={(type) => update({ ...block, action: type === "checkout" && offers[0] ? { type, offerId: offers[0].id } : { type: "advance" } })}
          />
          {!offers.length && <p className="text-xs text-muted-foreground">Para o botão levar ao checkout, cadastre uma oferta na aba Ofertas.</p>}
          {block.action.type === "checkout" && (
            <SelectField
              label="Oferta"
              value={block.action.offerId}
              options={offers.map((o, i) => ({ value: o.id, label: `Oferta ${i + 1} · ${o.provider}` }))}
              onChange={(offerId) => update({ ...block, action: { type: "checkout", offerId } })}
            />
          )}
          {block.action.type === "advance" && <p className="text-xs text-muted-foreground">Na última etapa, o botão que avança não aparece.</p>}
        </>
      );
    case "percentages":
      return <PercentagesFields block={block} update={update} />;
    case "leadForm":
      return (
        <>
          <LeadFieldsEditor value={block} set={(patch) => update({ ...block, ...patch })} />
          <p className="text-xs text-muted-foreground">O botão da etapa envia o formulário. O texto dele fica no bloco Botão.</p>
        </>
      );
    case "loading":
      return (
        <>
          <ItemList<Extract<Block, { type: "loading" }>["messages"][number]>
            items={block.messages}
            onChange={(messages) => update({ ...block, messages })}
            min={1}
            max={10}
            addLabel="Mensagem"
            create={() => ({ text: "Nova mensagem", durationMs: 1500 })}
            render={(message, change) => (
              <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                <TextField label="Texto" value={message.text} onChange={(text) => change({ ...message, text })} />
                <NumberField label="Duração (ms)" min={300} max={10000} step={100} value={message.durationMs} onChange={(durationMs) => change({ ...message, durationMs: Math.max(300, Math.min(10000, durationMs ?? 300)) })} />
              </div>
            )}
          />
          <p className="text-xs text-muted-foreground">A etapa avança sozinha no fim, sem botão.</p>
        </>
      );
    case "timer":
      return (
        <>
          <SelectField
            label="Oferta"
            value={block.offerId}
            options={offers.map((o, i) => ({ value: o.id, label: `Oferta ${i + 1} · ${o.provider}` }))}
            onChange={(offerId) => update({ ...block, offerId })}
          />
          {!offers.find((o) => o.id === block.offerId)?.promo && <p className="text-xs text-warning">A contagem usa o prazo real da promoção. Ative o preço promocional na oferta.</p>}
          <TextField label="Título (some quando o prazo acaba)" value={block.title} onChange={(title) => update({ ...block, title: title || undefined })} />
          <TextField label="Texto quando expirar" value={block.expiredText} onChange={(expiredText) => update({ ...block, expiredText })} />
          <p className="text-xs text-muted-foreground">Na última etapa, o botão leva ao checkout desta oferta.</p>
        </>
      );
    case "options":
      return (
        <>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Rótulo das opções" placeholder="Você é:" value={block.prompt} onChange={(v) => update({ ...block, prompt: v || undefined })} />
            <TextField label="Rodapé" placeholder="⏱ Leva 2 minutos" value={block.footnote} onChange={(v) => update({ ...block, footnote: v || undefined })} />
          </div>
          <AnswersSection value={block} set={(patch) => update({ ...block, ...patch })} cloudName={cloudName} />
          <p className="text-xs text-muted-foreground">O texto do botão fica no bloco Botão. Sem ele, a etapa usa o botão automático quando precisa.</p>
        </>
      );
    case "video":
      return (
        <>
          <VslForm inBlock step={videoAsStep(block, stepId ?? "")} onChange={(s) => update({ ...block, ...videoCore({ ...block, ...s, type: "video" }), video: s.video })} offers={offers} quizId={quizId} cloudName={cloudName} />
          <p className="text-xs text-muted-foreground">O botão de compra é o do vídeo e aparece no tempo escolhido. A etapa não ganha o botão automático.</p>
        </>
      );
    case "result":
      return (
        <ResultForm
          inBlock
          step={{ id: stepId ?? "", type: "result", name: "", hidden: false, variants: block.variants, fallback: block.fallback, voiceNote: block.voiceNote, ctaLabel: "Continuar" }}
          onChange={(s) => update({ ...block, variants: s.variants, fallback: s.fallback, voiceNote: s.voiceNote })}
          offers={offers}
          quizId={quizId}
          cloudName={cloudName}
        />
      );
    case "testimonials":
      return (
        <SocialProofForm
          inBlock
          step={{ id: stepId ?? "", type: "socialProof", name: "", hidden: false, layout: block.layout, items: block.items, ctaLabel: "Continuar" }}
          onChange={(s) => update({ ...block, layout: s.layout, items: s.items })}
          offers={offers}
          cloudName={cloudName}
        />
      );
    case "spacer":
      return <NumberField label="Altura (px)" min={4} max={200} step={4} value={block.height} onChange={(height) => update({ ...block, height: Math.max(4, Math.min(200, height ?? 24)) })} />;
    case "divider":
      return (
        <>
          <SegmentedField
            label="Linha"
            value={block.line}
            options={[
              { value: "solid", label: "Contínua" },
              { value: "dashed", label: "Tracejada" },
              { value: "dotted", label: "Pontilhada" },
            ]}
            onChange={(line) => update({ ...block, line })}
          />
          <NumberField label="Espessura (px)" min={1} max={8} value={block.thickness} onChange={(thickness) => update({ ...block, thickness: Math.max(1, Math.min(8, thickness ?? 1)) })} />
          <p className="text-xs text-muted-foreground">A cor da linha é a cor do texto, na aba Estilo.</p>
        </>
      );
    case "columns":
      return <ColumnsFields block={block} update={update} fields={{ questions, cloudName, quizId, steps, stepId, offers }} total={total} />;
    case "badge":
      return (
        <>
          <SelectField
            label="Onde fica"
            value={block.placement}
            options={[
              { value: "flow", label: "No meio da página" },
              { value: "top-left", label: "Preso no canto de cima, à esquerda" },
              { value: "top-right", label: "Preso no canto de cima, à direita" },
              { value: "bottom-left", label: "Preso no canto de baixo, à esquerda" },
              { value: "bottom-right", label: "Preso no canto de baixo, à direita" },
            ]}
            onChange={(placement) => update({ ...block, placement })}
          />
          <TextField label="Texto" value={block.text} onChange={(text) => update({ ...block, text: text || undefined })} />
          <MediaField
            label="Ícone (opcional)"
            value={block.image}
            allowAnimated={false}
            sizing={false}
            cloudName={cloudName}
            onChange={(image) => update({ ...block, image: image?.kind === "image" ? image : undefined })}
          />
        </>
      );
  }
}

type ColumnsBlock = Extract<Block, { type: "columns" }>;
type InnerFields = Omit<FieldsProps, "block" | "update">;

// Colunas: cada uma com a própria lista de blocos de conteúdo. O limite de 30 conta os de dentro.
function ColumnsFields({ block, update, fields, total }: { block: ColumnsBlock; update: (b: Block) => void; fields: InnerFields; total?: number }) {
  // O bloco de dentro aberto é o mesmo da prévia: clicar nele lá abre aqui, com as abas de qualquer bloco.
  const { activeId, select } = useContext(EditorContext);
  const open = activeId;
  const setOpen = (id: string | null) => select(id ?? block.id);
  const full = (total ?? 0) >= MAX_BLOCKS;
  const setColumn = (i: number, column: ColumnBlock[]) => update({ ...block, columns: block.columns.map((c, j) => (j === i ? column : c)) });
  const setCount = (count: number) => {
    if (count === block.columns.length) return;
    if (count > block.columns.length) return update({ ...block, columns: [...block.columns, []] });
    const dropped = block.columns[block.columns.length - 1];
    if (dropped.length && !window.confirm(`Tirar a última coluna e os ${dropped.length} blocos dela?`)) return;
    update({ ...block, columns: block.columns.slice(0, count) });
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <SegmentedField label="Colunas" value={String(block.columns.length) as "2" | "3"} options={[{ value: "2", label: "2" }, { value: "3", label: "3" }]} onChange={(v) => setCount(Number(v))} />
        <NumberField label="Espaço entre (px)" min={0} max={48} value={block.gap} onChange={(gap) => update({ ...block, gap: Math.max(0, Math.min(48, gap ?? 12)) })} />
      </div>
      {block.columns.length === 2 && (
        <SegmentedField
          label="Proporção"
          value={block.ratio}
          options={[
            { value: "1:1", label: "Iguais" },
            { value: "1:2", label: "Direita maior" },
            { value: "2:1", label: "Esquerda maior" },
          ]}
          onChange={(ratio) => update({ ...block, ratio })}
        />
      )}
      {block.columns.map((column, i) => (
        <fieldset key={i} className="grid gap-2 rounded-md border p-2.5">
          <legend className="px-1 text-xs font-semibold">Coluna {i + 1}</legend>
          {column.map((inner, k) => (
            <div key={inner.id} className="grid gap-2 rounded-md border bg-background p-2">
              <div className="flex items-center gap-2 text-xs">
                <button type="button" className="min-w-0 flex-1 truncate text-left font-medium" aria-expanded={open === inner.id} onClick={() => setOpen(open === inner.id ? null : inner.id)}>
                  {BLOCK_LABELS[inner.type]} · <span className="font-normal text-muted-foreground">{summary(inner)}</span>
                </button>
                <button type="button" aria-label="Tirar da coluna" className="text-muted-foreground hover:text-destructive" onClick={() => setColumn(i, column.filter((_, j) => j !== k))}>
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>
              {open === inner.id && <BlockEditor {...fields} block={inner} update={(next) => setColumn(i, column.map((b, j) => (j === k ? (next as ColumnBlock) : b)))} />}
            </div>
          ))}
          {column.length < 6 && !full && (
            <SelectField
              label="Adicionar na coluna"
              value=""
              options={[{ value: "", label: "Escolha um bloco" }, ...COLUMN_BLOCK_TYPES.map((type) => ({ value: type, label: BLOCK_LABELS[type] }))]}
              onChange={(type) => {
                if (!type) return;
                const created = newBlock(type as ColumnBlock["type"]) as ColumnBlock;
                setColumn(i, [...column, created]);
                setOpen(created.id);
              }}
            />
          )}
        </fieldset>
      ))}
      <p className="text-xs text-muted-foreground">Ficam lado a lado também no celular. Não aceitam Opções, Botão, Selo nem outras colunas.</p>
    </>
  );
}

type PercentagesBlock = Extract<Block, { type: "percentages" }>;

function PercentagesFields({ block, update }: { block: PercentagesBlock; update: (b: Block) => void }) {
  const set = (patch: Partial<PercentagesBlock>) => update({ ...block, ...patch });
  return (
    <>
      <SegmentedField
        label="Formato"
        value={block.format}
        options={[
          { value: "cards", label: "Cards com círculo" },
          { value: "bars", label: "Barras" },
          { value: "ring", label: "Círculo único" },
        ]}
        onChange={(format) => set({ format })}
      />
      {block.format === "ring" && block.items.length > 1 && <p className="text-xs text-muted-foreground">O círculo único mostra só o primeiro item; os outros ficam guardados.</p>}
      <ItemList<PercentagesBlock["items"][number]>
        compact
        items={block.items}
        onChange={(items) => set({ items })}
        min={1}
        max={6}
        addLabel="Item"
        create={() => ({ id: newId(), label: "Novo item", value: 75 })}
        render={(item, change) => (
          <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-1.5">
            <TextField label="Texto" value={item.label} onChange={(label) => change({ ...item, label })} />
            <NumberField label="%" min={0} max={100} value={item.value} onChange={(v) => change({ ...item, value: Math.max(0, Math.min(100, Math.round(v ?? 0))) })} />
          </div>
        )}
      />
      <TextField label="Embaixo do número (opcional)" placeholder="compatível" value={block.caption} onChange={(caption) => set({ caption: caption || undefined })} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Duração de cada (s)" min={0.5} max={8} step={0.5} value={block.durationMs / 1000} onChange={(v) => set({ durationMs: Math.max(500, Math.min(8000, Math.round((v ?? 3) * 1000))) })} />
        <SegmentedField
          label="Começam"
          value={block.start}
          options={[
            { value: "stagger", label: "Um após o outro" },
            { value: "together", label: "Juntos" },
          ]}
          onChange={(start) => set({ start })}
        />
      </div>
      <CheckboxField label="Mostrar ✓ no fim" checked={block.showCheck} onChange={(showCheck) => set({ showCheck })} />
      <CheckboxField label="Segurar o botão até a animação terminar" checked={block.lockButton} onChange={(lockButton) => set({ lockButton })} />
      <div className="grid grid-cols-3 gap-2">
        {(["low", "mid", "high"] as const).map((key) => (
          <label key={key} className="grid gap-1 text-sm">
            <span className="font-medium">{key === "low" ? "Até 33" : key === "mid" ? "Até 66" : "Acima"}</span>
            <input
              type="color"
              aria-label={`Cor ${key}`}
              value={block.colors[key]}
              onChange={(e) => set({ colors: { ...block.colors, [key]: e.target.value.toUpperCase() } })}
              className="h-8 w-full rounded border"
            />
          </label>
        ))}
      </div>
    </>
  );
}

const isInteractive = (b: Block) => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type);

const TABS = [
  ["content", "Conteúdo"],
  ["style", "Estilo"],
  ["rules", "Regras"],
] as const;
type Tab = (typeof TABS)[number][0];

// Remove chaves vazias do estilo; sem nada, o bloco volta a seguir o tema.
const cleanStyle = (style: BlockStyle | undefined): BlockStyle | undefined => {
  if (!style) return undefined;
  const entries = Object.entries(style).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as BlockStyle) : undefined;
};

// O que vale para todos os blocos abertos da etapa, inclusive os de dentro das colunas.
type EditorShared = {
  tab: Tab;
  setTab: (tab: Tab) => void;
  activeId: string | null;
  select: (id: string | null) => void;
  previous: RuleQuestion[];
  onApplyToAll?: (type: BlockType, style: BlockStyle) => void;
};
const EditorContext = createContext<EditorShared>({ tab: "content", setTab: () => {}, activeId: null, select: () => {}, previous: [] });

// As mesmas três abas em todo bloco. A aba escolhida vale para o próximo bloco clicado: quem está mexendo no
// estilo clica de elemento em elemento na prévia e continua no Estilo.
function BlockEditor(props: FieldsProps) {
  const { block, update, questions } = props;
  const { tab, setTab, previous, onApplyToAll } = useContext(EditorContext);
  const style = ("style" in block ? block.style : undefined) as BlockStyle | undefined;
  const setStyle = (next: BlockStyle | undefined) => update({ ...block, style: cleanStyle(next) } as Block);
  const hasStyle = block.type !== "spacer";
  return (
    <>
      <div role="tablist" aria-label="Seções do bloco" className="flex rounded-md border p-0.5 text-xs font-medium">
        {TABS.filter(([value]) => value !== "style" || hasStyle).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`flex-1 rounded px-2 py-1 ${tab === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {(tab === "content" || (tab === "style" && !hasStyle)) && <BlockFields {...props} />}
      {tab === "style" && hasStyle && (
        <>
          {block.type === "media" ? <ImageStyleFields block={block} onChange={update} /> : <PlacementFields style={style} onChange={setStyle} />}
          <TextStyleFields style={style} onChange={(next) => setStyle(next as BlockStyle | undefined)} />
          <SpacingFields key={block.id} style={style} onChange={setStyle} />
          <BoxStyleFields block={block} style={style} onChange={setStyle} onApplyToAll={onApplyToAll && style ? () => onApplyToAll(block.type, style) : undefined} />
        </>
      )}
      {tab === "rules" && (
        <>
          <RulesFields rules={block.rules} onChange={(rules) => update({ ...block, rules } as Block)} questions={previous} allowAnswerRule={!isInteractive(block)} />
          {isInteractive(block) && <p className="text-xs text-muted-foreground">Opções não somem por resposta: parte das pessoas não veria a pergunta e o Funil perderia a base.</p>}
          {questions.length > previous.length && <p className="text-xs text-muted-foreground">Só aparecem perguntas que vêm antes desta etapa.</p>}
        </>
      )}
    </>
  );
}

// Bloco aberto dentro de umas colunas: o bloco de colunas fica aberto junto.
const holds = (block: Block, id: string | null) => block.type === "columns" && id !== null && block.columns.some((c) => c.some((b) => b.id === id));

export function BlocksForm({ step, onChange, issues, cloudName, quizId, steps = [], offers, activeBlockId, onActiveBlock, onApplyStyleToAll }: StepFormProps<BlocksStep>) {
  const dndId = useId();
  const [localOpen, setLocalOpen] = useState<string | null>(step.blocks[0]?.id ?? null);
  // Com a prévia ligada, o bloco aberto vem de fora (clicar na prévia abre aqui).
  const open = onActiveBlock ? (activeBlockId ?? null) : localOpen;
  const setOpen = onActiveBlock ?? setLocalOpen;
  const [tab, setTab] = useState<Tab>("content");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Perguntas do quiz: etapas antigas e etapas de blocos com Opções.
  const questions: RuleQuestion[] = steps.flatMap((s) => {
    const q = optionsOf(s);
    return q && s.id !== step.id ? [{ id: s.id, name: s.name, options: q.options }] : [];
  });
  const here = steps.findIndex((s) => s.id === step.id);
  const previous: RuleQuestion[] = (here < 0 ? steps : steps.slice(0, here)).flatMap((s) => {
    const q = optionsOf(s);
    return q ? [{ id: s.id, name: s.name, options: q.options }] : [];
  });
  const hasInteractive = step.blocks.some(isInteractive);
  const blocks = step.blocks;
  const total = countWithColumns(blocks);
  const setBlocks = (next: Block[]) => onChange({ ...step, blocks: next });

  const add = (type: BlockType) => {
    const created = newBlock(type);
    const block = withOffer(created, offers[0]?.id);
    if (total + countWithColumns([block]) > MAX_BLOCKS) return;
    const openAt = blocks.findIndex((b) => b.id === open || holds(b, open));
    const at = openAt >= 0 ? openAt + 1 : blocks.length;
    setBlocks([...blocks.slice(0, at), block, ...blocks.slice(at)]);
    setOpen(block.id);
  };
  const applyTemplate = (template: BlockTemplate) => {
    if (blocks.length && !window.confirm(`Trocar os ${blocks.length} blocos desta etapa pelo modelo "${BLOCK_TEMPLATES[template].label}"?`)) return;
    const next = templateBlocks(template);
    setBlocks(next);
    setOpen(next[0]?.id ?? null);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = blocks.findIndex((b) => b.id === active.id);
    const to = blocks.findIndex((b) => b.id === over.id);
    if (from >= 0 && to >= 0) setBlocks(arrayMove(blocks, from, to));
  };

  const shared: EditorShared = { tab, setTab, activeId: open, select: setOpen, previous, onApplyToAll: onApplyStyleToAll };

  return (
    <EditorContext.Provider value={shared}>
    <div className="grid gap-4">
      <details className="rounded-lg border bg-background p-3" open={blocks.length === 0}>
        <summary className="cursor-pointer text-sm font-semibold">Modelos</summary>
        <div className="mt-3 grid gap-2">
          {(Object.keys(BLOCK_TEMPLATES) as BlockTemplate[]).map((key) => (
            <button key={key} type="button" onClick={() => applyTemplate(key)} className="grid rounded-md border p-2.5 text-left hover:bg-muted">
              <span className="text-sm font-medium">{BLOCK_TEMPLATES[key].label}</span>
              <span className="text-xs text-muted-foreground">{BLOCK_TEMPLATES[key].hint}</span>
            </button>
          ))}
        </div>
      </details>

      <div className="grid gap-2 rounded-lg border bg-background p-3">
        <p className="text-sm font-semibold">Página da etapa</p>
        <SegmentedField
          label="Conteúdo na tela"
          value={step.verticalAlign ?? "top"}
          options={[
            { value: "top", label: "Topo" },
            { value: "center", label: "Centro" },
            { value: "bottom", label: "Base" },
          ]}
          onChange={(verticalAlign) => onChange({ ...step, verticalAlign: verticalAlign === "top" ? undefined : verticalAlign })}
        />
        <NumberField
          label="Espaço entre blocos (px)"
          hint="Vazio: 16."
          min={0}
          max={64}
          value={step.gap}
          onChange={(gap) => onChange({ ...step, gap: gap === undefined ? undefined : Math.max(0, Math.min(64, Math.round(gap))) })}
        />
        <p className="text-xs text-muted-foreground">Vale no Montar e no Testar como a pessoa. Bloco com posição No fim ou Presa embaixo continua embaixo.</p>
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-medium">Blocos</p>
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
            {blocks.map((block, index) => {
              const expanded = open === block.id || holds(block, open);
              const update = (next: Block) => setBlocks(blocks.map((b) => (b.id === block.id ? next : b)));
              return (
                <SortableItem key={block.id} id={block.id}>
                  {(handle) => (
                    <>
                      <div className="flex min-w-0 items-center gap-1">
                        {handle}
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setOpen(expanded ? null : block.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted"
                        >
                          <BlockTypeIcon type={block.type} className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="shrink-0 text-xs font-semibold text-muted-foreground">{BLOCK_LABELS[block.type]}</span>
                          <span className="truncate text-sm">{summary(block)}</span>
                          <ChevronDown className={`ml-auto size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="Duplicar bloco"
                          disabled={total + countWithColumns([block]) > MAX_BLOCKS || isInteractive(block)}
                          onClick={() => setBlocks([...blocks.slice(0, index + 1), freshBlock(structuredClone(block)), ...blocks.slice(index + 1)])}
                          className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                        >
                          <Copy className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Apagar bloco"
                          onClick={() => setBlocks(blocks.filter((b) => b.id !== block.id))}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      {expanded && (
                        <div className="grid gap-3">
                          <BlockEditor
                            block={block}
                            update={update}
                            questions={questions}
                            cloudName={cloudName}
                            quizId={quizId}
                            steps={steps}
                            stepId={step.id}
                            offers={offers}
                            total={total}
                          />
                        </div>
                      )}
                    </>
                  )}
                </SortableItem>
              );
            })}
          </SortableContext>
        </DndContext>
        {blocks.length === 0 && <p className="text-xs text-muted-foreground">Nenhum bloco. Escolha um modelo ou adicione abaixo.</p>}
      </div>

      {total < MAX_BLOCKS && (
        <div className="grid gap-1.5">
          <p className="text-xs text-muted-foreground">Clique para adicionar {open ? "abaixo do bloco aberto" : "no fim"}, ou arraste para a prévia</p>
          <div className="grid grid-cols-3 gap-1.5">
            {BLOCK_TYPES.map((type) => {
              const noOffer = needsOffer(type) && offers.length === 0;
              const locked = (hasInteractive && (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(type)) || noOffer;
              return (
              <button
                key={type}
                type="button"
                disabled={locked}
                title={noOffer ? "Cadastre uma oferta na aba Ofertas para usar este bloco." : locked ? "Esta etapa já tem um bloco interativo. Para usar outro, apague o atual ou crie outra etapa." : "Clique para adicionar ou arraste para a prévia"}
                draggable={!locked}
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_NEW, type);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => add(type)}
                className="flex cursor-grab flex-col items-center gap-1 rounded-md border border-dashed px-1.5 py-2 text-center text-[11px] leading-tight hover:bg-muted active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
              >
                <BlockTypeIcon type={type} className="size-5 text-muted-foreground" />
                {BLOCK_LABELS[type]}
              </button>
              );
            })}
          </div>
        </div>
      )}

      <TextField
        label="Texto do botão automático"
        hint="Some quando a etapa tem um bloco Botão que avança. Vazio: Continuar."
        placeholder="Continuar"
        value={step.ctaLabel}
        onChange={(ctaLabel) => onChange({ ...step, ctaLabel: ctaLabel || undefined })}
        error={errorAt(issues, "ctaLabel")}
      />
    </div>
    </EditorContext.Provider>
  );
}
