"use client";

import { useActionState } from "react";
import { coletarOfertaAction, type FormState } from "../actions";

// Cola o link do Swipe Offers e enfileira a coleta. Erros de validação voltam do servidor.
export function ColetarForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(coletarOfertaAction, null);
  const erro = state && !state.success ? state.error : null;
  return (
    <form action={action} className="grid gap-2" aria-label="Coletar oferta">
      <label htmlFor="link-oferta" className="text-sm font-semibold">
        Link da oferta no Swipe Offers
      </label>
      <div className="flex flex-wrap gap-3">
        <input
          id="link-oferta"
          name="link"
          type="url"
          required
          placeholder="https://www.swipeoffers.com.br/swipe-files/…"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? "link-oferta-erro" : "link-oferta-dica"}
          className="h-11 min-w-64 grow rounded-[10px] border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {pending ? "Enviando…" : "Coletar"}
        </button>
      </div>
      {erro ? (
        <p id="link-oferta-erro" role="alert" className="text-xs text-destructive">
          {erro}
        </p>
      ) : (
        <p id="link-oferta-dica" className="text-xs text-muted-foreground">
          Baixa anúncios e arquivos para o nosso armazenamento e manda o link do funil para a captura de quiz.
        </p>
      )}
    </form>
  );
}
