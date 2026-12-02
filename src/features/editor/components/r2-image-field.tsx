"use client";

import { useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { maxSideFor, shrinkImage } from "@/features/media/shrink-image";
import { signVoiceNoteUploadAction } from "../actions";
import { Field } from "./fields";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Mesmo caminho do vídeo da VSL: URL assinada pelo servidor e PUT direto no R2 (independe da chave do Cloudinary).
export async function putToR2(quizId: string, category: "audio" | "image", file: File): Promise<string> {
  const signed = await signVoiceNoteUploadAction(quizId, category, file.type);
  if (!signed.success) throw new Error(signed.error);
  const response = await fetch(signed.data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!response.ok) throw new Error(`R2 recusou o envio (${response.status})`);
  return signed.data.publicUrl;
}

/** Imagem enviada ao R2; guarda só a URL pública. */
export function R2ImageField({ label, hint, value, quizId, round = false, onChange }: {
  label: string;
  hint?: string;
  value: string | undefined;
  quizId?: string;
  round?: boolean;
  onChange: (value: string | undefined) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const disabled = busy || !quizId;

  async function onFile(file: File | undefined) {
    if (!file || !quizId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("Use JPG, PNG ou WebP");
    setBusy(true);
    setError(undefined);
    try {
      const small = await shrinkImage(file, maxSideFor(round));
      if (small.size > MAX_IMAGE_BYTES) return setError("Imagem acima de 5 MB");
      onChange(await putToR2(quizId, "image", small));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no upload");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label={label} error={error} hint={hint}>
      <div className="flex items-center gap-3">
        {value && (
          // eslint-disable-next-line @next/next/no-img-element -- prévia pequena no Studio
          <img src={value} alt="" className={`size-12 object-cover ${round ? "rounded-full" : "rounded-md"}`} />
        )}
        <div
          role="button"
          tabIndex={0}
          aria-disabled={disabled}
          onClick={() => !disabled && input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !disabled && (e.preventDefault(), input.current?.click())}
          onDragOver={(e: DragEvent) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e: DragEvent) => {
            e.preventDefault();
            setOver(false);
            if (!disabled) void onFile(e.dataTransfer.files?.[0]);
          }}
          onPaste={(e: ClipboardEvent) => !disabled && void onFile(e.clipboardData.files?.[0])}
          className={`flex-1 cursor-pointer rounded-lg border-2 border-dashed px-3 py-3 text-center text-xs transition-colors ${
            over ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
          } ${disabled ? "pointer-events-none opacity-60" : ""}`}
        >
          {busy ? "Enviando…" : over ? "Solte para enviar" : "Arraste, clique ou cole (Cmd+V)"}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {value && !busy && (
          <button type="button" className="text-xs text-destructive" onClick={() => onChange(undefined)}>
            Remover
          </button>
        )}
      </div>
    </Field>
  );
}
