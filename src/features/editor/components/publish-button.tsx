"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import type { QuizDocument } from "@/features/quiz/document/schema";
import { publishAction } from "../actions";

type Props = {
  quizId: string;
  document: QuizDocument;
  draftValid: boolean;
  flush: () => Promise<boolean>;
  revision: () => number;
  nextVersion: number;
  onSelectStep: (id: string) => void;
  onOpenPanel: (panel: "theme") => void;
};

// Pendências sem etapa que moram em Tema e navegação.
const THEME_CODES = new Set(["vsl-mode-without-vsl"]);

export function PublishButton({ quizId, document: doc, draftValid, flush, revision, nextVersion, onSelectStep, onOpenPanel }: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const issues = validateForPublish(doc);
  const blocked = !draftValid || issues.length > 0;

  const publish = () =>
    startTransition(async () => {
      setMessage(null);
      if (!(await flush())) {
        setOpen(true);
        setMessage({ ok: false, text: "Não foi possível salvar o rascunho antes de publicar." });
        return;
      }
      const result = await publishAction(quizId, revision());
      setOpen(true);
      if (result.success) router.refresh(); // status e link "ver no ar" vêm do servidor
      setMessage(result.success ? { ok: true, text: `Versão ${result.data.versionNumber} publicada.` } : { ok: false, text: result.error });
    });

  return (
    <div className="relative flex items-center gap-2">
      {blocked && (
        <button type="button" className="text-xs text-warning hover:underline" onClick={() => setOpen((o) => !o)}>
          {!draftValid ? "Campos com erro" : issues.length === 1 ? "1 pendência" : `${issues.length} pendências`}
        </button>
      )}
      <Button onClick={publish} disabled={pending || blocked}>
        {pending ? "Publicando…" : `Publicar v${nextVersion}`}
      </Button>
      {open && (blocked || message) && (
        <div className="absolute top-full right-0 z-20 mt-2 grid w-72 max-w-[calc(100vw-1.5rem)] gap-2 rounded-lg border bg-background p-3 text-xs shadow-lg">
          <button type="button" className="justify-self-end text-muted-foreground" onClick={() => setOpen(false)} aria-label="Fechar">✕</button>
          {message && <p className={message.ok ? "text-success" : "text-destructive"}>{message.text}</p>}
          {!draftValid && <p className="text-destructive">Corrija os campos marcados para publicar.</p>}
          {issues.length > 0 && (
            <>
              <p className="font-semibold">{issues.length === 1 ? "1 pendência" : `${issues.length} pendências`}</p>
              <ul className="grid gap-1.5">
                {issues.map((issue, i) => {
                  const go = issue.stepId
                    ? () => onSelectStep(issue.stepId!)
                    : THEME_CODES.has(issue.code)
                      ? () => onOpenPanel("theme")
                      : null;
                  return (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-warning" aria-hidden>●</span>
                      <span className="flex-1">{issue.message}</span>
                      {go && (
                        <button
                          type="button"
                          className="shrink-0 font-medium text-primary hover:underline"
                          onClick={() => {
                            go();
                            setOpen(false);
                          }}
                        >
                          ir →
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
