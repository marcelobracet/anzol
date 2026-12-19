"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AtSign,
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
import { ADDABLE_STEP_TYPES, OFFER_STEP_TYPES, STEP_TYPE_LABELS, type AddableStepType } from "../document-ops";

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
};

function StepRow({ step, index, selected, invalid, canRemove, ...actions }: {
  step: Step;
  index: number;
  selected: boolean;
  invalid: boolean;
  canRemove: boolean;
} & Pick<Props, "onSelect" | "onDuplicate" | "onRemove" | "onToggleHidden">) {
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
          </span>
        </span>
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
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ol className="grid grid-cols-1 gap-1.5">
            {steps.map((step, index) => (
              <StepRow
                key={step.id}
                step={step}
                index={index}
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
