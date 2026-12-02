"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X } from "lucide-react";
import { useId, type ReactNode } from "react";

export const control =
  "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && !error && <span className="text-xs text-muted-foreground">{hint}</span>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </label>
  );
}

type TextProps = {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
};

export function TextField({ label, value, onChange, error, hint, multiline, maxLength = 500, placeholder }: TextProps) {
  const props = {
    value: value ?? "",
    maxLength,
    placeholder,
    "aria-invalid": Boolean(error),
    className: control,
  };
  return (
    <Field label={label} error={error} hint={hint}>
      {multiline ? (
        <textarea {...props} rows={4} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...props} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

type NumberProps = {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  error?: string;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
};

export function NumberField({ label, value, onChange, error, hint, min, max, step }: NumberProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      <input
        type="number"
        className={control}
        value={value ?? ""}
        min={min}
        max={max}
        step={step}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      />
    </Field>
  );
}

type SelectProps<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
};

export function SelectField<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <Field label={label}>
      <select className={control} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

// Grupo do painel: título curto e linha separando do grupo anterior.
export function Section({ title, children, aside }: { title?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      {(title || aside) && (
        <div className="flex items-center justify-between gap-2">
          {title && <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

// Controle segmentado para poucas escolhas (2 ou 3) que cabem numa linha.
export function SegmentedField<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <div className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={`rounded-md px-2 py-1 text-sm ${o.value === value ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckboxField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function ColorField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label={label} error={error}>
      <span className="flex gap-2">
        <input
          type="color"
          className="h-8 w-10 shrink-0 cursor-pointer rounded border border-input"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
        <input className={control} value={value} maxLength={7} aria-invalid={Boolean(error)} onChange={(e) => onChange(e.target.value)} />
      </span>
    </Field>
  );
}

// Cor opcional: sem valor, a página usa o padrão (do tema ou contraste automático).
export function OptionalColorField({ label, value, fallback, onChange }: { label: string; value?: string; fallback: string; onChange: (v: string | undefined) => void }) {
  if (value === undefined) {
    return (
      <Field label={label}>
        <button type="button" className="h-8 rounded border border-dashed border-input px-2 text-left text-xs text-muted-foreground hover:bg-muted" onClick={() => onChange("#FFFFFF")}>
          Padrão ({fallback}) · personalizar
        </button>
      </Field>
    );
  }
  return (
    <div className="grid gap-1">
      <ColorField label={label} value={value} onChange={onChange} />
      <button type="button" className="justify-self-start text-xs text-muted-foreground hover:text-foreground" onClick={() => onChange(undefined)}>
        Voltar ao padrão
      </button>
    </div>
  );
}

export function SortableItem({ id, children, compact }: { id: string; children: (handle: ReactNode) => ReactNode; compact?: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label="Arrastar para reordenar"
      className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted active:cursor-grabbing"
    >
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`grid gap-2 rounded-lg border bg-background ${compact ? "p-1.5" : "p-3"} ${isDragging ? "relative z-10 shadow-lg ring-2 ring-primary/40" : ""}`}
    >
      {children(handle)}
    </div>
  );
}

// Lista de itens com adicionar/remover/reordenar (arrastando pela alça ou com o teclado); cada item renderiza o próprio formulário.
export function ItemList<T>({
  items,
  onChange,
  render,
  create,
  min = 0,
  max = Infinity,
  addLabel,
  compact,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T, update: (item: T) => void, index: number) => ReactNode;
  create: () => T;
  min?: number;
  max?: number;
  addLabel: string;
  compact?: boolean; // uma linha por item: alça, campos e remover lado a lado
}) {
  const dndId = useId(); // id estável evita divergência de hidratação no aria-describedby
  // Os itens não têm id próprio (ex.: mensagens do carregamento): a posição serve de id, como a key antiga.
  const keys = items.map((_, i) => `${dndId}-${i}`);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const update = (index: number, item: T) => onChange(items.map((current, i) => (i === index ? item : current)));
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  const add = () => onChange([...items, create()]);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = keys.indexOf(String(active.id));
    const to = keys.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onChange(arrayMove(items, from, to));
  };

  return (
    <div className="grid gap-3">
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          {items.map((item, index) => (
            <SortableItem key={keys[index]} id={keys[index]} compact={compact}>
              {(handle) =>
                compact ? (
                  <div className="flex items-start gap-1">
                    <span className="pt-1.5">{handle}</span>
                    <div className="min-w-0 flex-1">{render(item, (next) => update(index, next), index)}</div>
                    <button
                      type="button"
                      aria-label="Remover"
                      className="mt-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                      disabled={items.length <= min}
                      onClick={() => remove(index)}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                <>
                  <div className="flex items-center justify-between gap-1">
                    {handle}
                    <button
                      type="button"
                      className="rounded px-1.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-30"
                      disabled={items.length <= min}
                      onClick={() => remove(index)}
                    >
                      Remover
                    </button>
                  </div>
                  {render(item, (next) => update(index, next), index)}
                </>
                )
              }
            </SortableItem>
          ))}
        </SortableContext>
      </DndContext>
      {items.length < max && (
        <button type="button" className="rounded-lg border border-dashed py-2 text-sm hover:bg-muted" onClick={add}>
          + {addLabel}
        </button>
      )}
    </div>
  );
}
