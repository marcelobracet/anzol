"use client";

import { Bold, Braces, Highlighter, Italic, Link2, Palette, Strikethrough, Underline } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { availableVariables, variableMarkup } from "@/features/runtime/variables";
import type { Step } from "@/features/steps/schema";
import { colorMarks, insertAt, linkMarkup, MARKS, wrapSelection, type Edit } from "../rich-text-edit";
import { control } from "./fields";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  steps: Step[];
  stepId: string; // etapa atual: só as respostas anteriores entram em "Inserir dado"
  rows?: number;
  maxLength?: number;
  hint?: string;
};

const SWATCHES = ["#111827", "#dc2626", "#ea580c", "#16a34a", "#2563eb", "#9333ea"];

function ToolButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      // mouseDown não pode tirar o foco do textarea, senão a seleção se perde.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs hover:bg-muted ${active ? "bg-muted" : ""}`}
    >
      {children}
    </button>
  );
}

// Textarea com barra de formatação: insere a marcação na seleção (negrito, itálico, sublinhado, riscado,
// destaque, cor, link) e dados dinâmicos com texto reserva.
export function RichTextEditor({ label, value, onChange, steps, stepId, rows = 4, maxLength = 5000, hint }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<Edit | null>(null);
  const id = useId();
  const [panel, setPanel] = useState<"color" | "link" | "data" | null>(null);
  const [color, setColor] = useState("#dc2626");
  const [url, setUrl] = useState("https://");
  const [token, setToken] = useState("lead.firstName");
  const [fallback, setFallback] = useState("");
  const variables = availableVariables(steps, stepId);

  // Depois que o valor novo chega, devolve o foco e a seleção ao textarea.
  useEffect(() => {
    const edit = pending.current;
    const el = ref.current;
    if (!edit || !el || el.value !== edit.value) return;
    pending.current = null;
    el.focus();
    el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
  }, [value]);

  const selection = () => {
    const el = ref.current;
    return { start: el?.selectionStart ?? value.length, end: el?.selectionEnd ?? value.length };
  };
  const apply = (edit: Edit) => {
    if (maxLength && edit.value.length > maxLength) return;
    pending.current = edit;
    onChange(edit.value);
    setPanel(null);
  };
  const wrap = (open: string, close: string) => {
    const { start, end } = selection();
    apply(wrapSelection(value, start, end, open, close));
  };
  const insert = (snippet: string) => {
    const { start, end } = selection();
    apply(insertAt(value, start, end, snippet));
  };
  const link = linkMarkup(url, "");
  const togglePanel = (name: "color" | "link" | "data") => setPanel(panel === name ? null : name);

  return (
    <div className="grid gap-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div role="toolbar" aria-label="Formatação do trecho selecionado" className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-md border bg-background p-1 shadow-xs">
        <ToolButton label="Negrito" onClick={() => wrap(...MARKS.bold)}>
          <Bold className="size-3.5" />
        </ToolButton>
        <ToolButton label="Itálico" onClick={() => wrap(...MARKS.italic)}>
          <Italic className="size-3.5" />
        </ToolButton>
        <ToolButton label="Sublinhado" onClick={() => wrap(...MARKS.underline)}>
          <Underline className="size-3.5" />
        </ToolButton>
        <ToolButton label="Riscado" onClick={() => wrap(...MARKS.strike)}>
          <Strikethrough className="size-3.5" />
        </ToolButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolButton label="Cor do trecho" active={panel === "color"} onClick={() => togglePanel("color")}>
          <Palette className="size-3.5" />
        </ToolButton>
        <ToolButton label="Destaque" onClick={() => wrap(...MARKS.highlight)}>
          <Highlighter className="size-3.5" />
        </ToolButton>
        <ToolButton label="Link" active={panel === "link"} onClick={() => togglePanel("link")}>
          <Link2 className="size-3.5" />
        </ToolButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolButton label="Inserir dado" active={panel === "data"} onClick={() => togglePanel("data")}>
          <Braces className="size-3.5" />
          <span className="ml-1">Inserir dado</span>
        </ToolButton>
      </div>

      {panel === "color" && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border p-2">
          {SWATCHES.map((hex) => (
            <button key={hex} type="button" aria-label={`Cor ${hex}`} onMouseDown={(e) => e.preventDefault()} onClick={() => wrap(...colorMarks(hex))} className="size-6 rounded-full border" style={{ background: hex }} />
          ))}
          <input type="color" aria-label="Outra cor" value={color} onChange={(e) => setColor(e.target.value)} className="size-6 rounded border" />
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap(...colorMarks(color))} className="rounded border px-2 py-1 text-xs hover:bg-muted">
            Aplicar
          </button>
        </div>
      )}
      {panel === "link" && (
        <div className="grid gap-1.5 rounded-md border p-2">
          <input aria-label="Endereço do link" className={control} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{link ? "Aplica na seleção" : "Só links https://"}</span>
            <button
              type="button"
              disabled={!link}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { start, end } = selection();
                const label = value.slice(Math.min(start, end), Math.max(start, end)) || "link";
                const markup = linkMarkup(url, label);
                if (markup) apply(insertAt(value, start, end, markup));
              }}
              className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-40"
            >
              Aplicar link
            </button>
          </div>
        </div>
      )}
      {panel === "data" && (
        <div className="grid gap-1.5 rounded-md border p-2">
          <select aria-label="Dado" className={control} value={token} onChange={(e) => setToken(e.target.value)}>
            {variables.map((v) => (
              <option key={v.token} value={v.token}>
                {v.label}
              </option>
            ))}
          </select>
          <input aria-label="Texto reserva" className={control} value={fallback} onChange={(e) => setFallback(e.target.value)} placeholder="Texto reserva se faltar o dado (ex.: amiga)" />
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(variableMarkup(token, fallback))} className="justify-self-end rounded border px-2 py-1 text-xs hover:bg-muted">
            Inserir {variableMarkup(token, fallback)}
          </button>
        </div>
      )}

      <textarea id={id} ref={ref} className={control} rows={rows} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
