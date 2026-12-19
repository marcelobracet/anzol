"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  AtSign,
  Circle,
  CircleCheckBig,
  CircleCheck,
  CircleHelp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Hourglass,
  Info,
  LayoutGrid,
  Loader,
  Play,
  Plus,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import type { Step } from "@/features/steps/schema";
import type { StepType } from "@/features/steps/schema";
import type { StepReview } from "@/features/steps/shared/primitives";
import { ADDABLE_STEP_TYPES, OFFER_STEP_TYPES, STEP_TYPE_LABELS, reviewSummary, type AddableStepType } from "../document-ops";

// Marca de revisão: sem marca, precisa de atenção, tudo certo. Um toque passa para a próxima.
const NEXT_REVIEW: Record<"none" | StepReview["state"], StepReview["state"] | undefined> = { none: "attention", attention: "ok", ok: undefined };
export const REVIEW_LABELS = { none: "Sem marca", attention: "Precisa de atenção", ok: "Tudo certo" } as const;

export function ReviewIcon({ state, className = "size-3.5" }: { state: StepReview["state"] | undefined; className?: string }) {
  if (state === "ok") return <CircleCheckBig className={`${className} text-success`} aria-hidden />;
  if (state === "attention") return <AlertTriangle className={`${className} text-warning`} aria-hidden />;
  return <Circle className={`${className} text-muted-foreground/50`} aria-hidden />;
}

// Ícone por tipo de etapa: o mesmo na lista e no menu de adicionar.
export const STEP_TYPE_ICONS: Record<StepType, LucideIcon> = {
  question: CircleHelp,
  info: Info,
  socialProof: Star,
  loading: Loader,
  leadForm: AtSign,
  result: CircleCheck,
  blocks: LayoutGrid,
  vsl: Play,
  offerTimer: Hourglass,
};

type Props = {
  steps: Step[];
  selectedId: string | null;
  invalidIds: Set<string>;
  hasOffers: boolean;
  onSelect: (id: string) => void;
  onMove: (fromId: string, toId: string) => void;
  onAdd: (type: AddableStepType) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onToggleHidden: (id: string) => void;
  onReview: (id: string, review: StepReview | undefined) => void;
};

function StepRow({ step, index, selected, invalid, canRemove, ...actions }: {
  step: Step;
  index: number;
  selected: boolean;
  invalid: boolean;
  canRemove: boolean;
} & Pick<Props, "onSelect" | "onDuplicate" | "onRemove" | "onToggleHidden" | "onReview">) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id });
  const Icon = STEP_TYPE_ICONS[step.type];
  const icon = "rounded p-1.5 lg:p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group flex items-center gap-1 rounded-lg border bg-background px-1.5 py-1.5 text-sm ${
        selected ? "border-primary ring-1 ring-primary" : ""
      } ${isDragging ? "z-10 shadow-lg" : ""} ${step.hidden ? "opacity-50" : ""}`}
    >
      <button type="button" className="cursor-grab touch-none p-1 text-muted-foreground" aria-label="Arrastar" {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => actions.onSelect(step.id)}>
        <span
          className={`grid size-7 shrink-0 place-items-center rounded-md ${selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
          aria-hidden
        >
          <Icon className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {index + 1}. {step.name}
            {invalid && <span className="ml-1 text-destructive" title="Campos com erro">●</span>}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {STEP_TYPE_LABELS[step.type]}
            {step.hidden && " · oculta"}
            {step.review?.state === "attention" && step.review.note && ` · ${step.review.note}`}
          </span>
        </span>
      </button>
      {/* Fica sempre à vista: é o que a equipe procura ao bater o olho na lista. */}
      <button
        type="button"
        className="rounded p-1.5 lg:p-1 hover:bg-muted"
        title={`${REVIEW_LABELS[step.review?.state ?? "none"]}. Toque para marcar como ${REVIEW_LABELS[NEXT_REVIEW[step.review?.state ?? "none"] ?? "none"].toLowerCase()}`}
        aria-label={`Estado: ${REVIEW_LABELS[step.review?.state ?? "none"]}. Trocar`}
        onClick={() => {
          const state = NEXT_REVIEW[step.review?.state ?? "none"];
          // A nota só vale enquanto a etapa precisa de atenção.
          actions.onReview(step.id, state ? { state, ...(state === "attention" && step.review?.note ? { note: step.review.note } : {}) } : undefined);
        }}
      >
        <ReviewIcon state={step.review?.state} />
      </button>
      {/* Com mouse, os botões só ocupam espaço no hover ou no foco: invisíveis, eles cortavam o nome da etapa. */}
      <span className="flex [@media(hover:hover)]:w-0 [@media(hover:hover)]:overflow-hidden [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:w-auto [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:w-auto [@media(hover:hover)]:group-focus-within:opacity-100">
        <button type="button" className={icon} onClick={() => actions.onToggleHidden(step.id)} aria-label={step.hidden ? "Mostrar" : "Ocultar"}>
          {step.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
        <button type="button" className={icon} onClick={() => actions.onDuplicate(step.id)} aria-label="Duplicar">
          <Copy className="size-3.5" />
        </button>
        <button type="button" className={icon} disabled={!canRemove} onClick={() => actions.onRemove(step.id)} aria-label="Excluir">
          <Trash2 className="size-3.5" />
        </button>
      </span>
    </li>
  );
}

export function StepList({ steps, selectedId, invalidIds, hasOffers, onSelect, onMove, onAdd, ...actions }: Props) {
  const [adding, setAdding] = useState(false);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const summary = reviewSummary(steps);
  // Filtrar não muda a ordem: arrastar continua valendo entre as que aparecem.
  const shown = onlyAttention ? steps.filter((s) => s.review?.state === "attention") : steps;
  const dndId = useId(); // id estável evita divergência de hidratação no aria-describedby

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
  };

  return (
    <div className="grid grid-cols-1 gap-3">
      {(summary.ok > 0 || summary.attention > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <ReviewIcon state="attention" className="size-3" /> {summary.attention}
          </span>
          <span className="flex items-center gap-1">
            <ReviewIcon state="ok" className="size-3" /> {summary.ok}
          </span>
          <span className="flex items-center gap-1">
            <ReviewIcon state={undefined} className="size-3" /> {summary.none}
          </span>
          {summary.attention > 0 && (
            <button type="button" aria-pressed={onlyAttention} onClick={() => setOnlyAttention(!onlyAttention)} className="ml-auto underline-offset-2 hover:text-foreground hover:underline">
              {onlyAttention ? "Ver todas" : "Só as que precisam de atenção"}
            </button>
          )}
        </div>
      )}
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ol className="grid grid-cols-1 gap-1.5">
            {shown.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                index={steps.indexOf(step)}
                selected={step.id === selectedId}
                invalid={invalidIds.has(step.id)}
                canRemove={steps.length > 1}
                onSelect={onSelect}
                {...actions}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {adding ? (
        <div className="grid gap-2 rounded-lg border bg-background p-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-muted-foreground">Nova etapa</span>
            <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setAdding(false)}>
              Cancelar
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {ADDABLE_STEP_TYPES.map((type) => {
              const Icon = STEP_TYPE_ICONS[type];
              const locked = OFFER_STEP_TYPES.has(type) && !hasOffers;
              return (
                <button
                  key={type}
                  type="button"
                  disabled={locked}
                  title={locked ? "Crie uma oferta primeiro" : undefined}
                  className="grid justify-items-center gap-1 rounded-md border px-1 py-2 text-center text-[11px] leading-tight hover:border-primary hover:bg-muted disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-transparent"
                  onClick={() => {
                    onAdd(type);
                    setAdding(false);
                  }}
                >
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  {STEP_TYPE_LABELS[type]}
                </button>
              );
            })}
          </div>
          <p className="px-1 text-[11px] text-muted-foreground">Toda etapa nova nasce em blocos: o tipo é só o ponto de partida.</p>
          {!hasOffers && <p className="px-1 text-[11px] text-muted-foreground">VSL e Oferta com prazo pedem uma oferta criada antes.</p>}
        </div>
      ) : (
        <button
          type="button"
          className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" /> Adicionar etapa
        </button>
      )}
    </div>
  );
}
