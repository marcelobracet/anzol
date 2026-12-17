"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { capturarDeNovoAction } from "../actions";

const BTN = "inline-flex h-11 items-center justify-center rounded-[10px] border bg-card px-4 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60";

/** Pede confirmação, trava enquanto envia e não deixa um segundo clique criar outra captura. */
export function CapturarDeNovoBotao({ ofertaId, primario = false }: { ofertaId: string; primario?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const confirmar = () =>
    start(async () => {
      setErro(null);
      const r = await capturarDeNovoAction(ofertaId);
      if (!r.success) setErro(r.error);
      else { setConfirmando(false); router.refresh(); }
    });
  if (!confirmando) {
    return (
      <button type="button" className={primario ? `${BTN} border-primary bg-primary text-primary-foreground hover:bg-primary/90` : BTN} onClick={() => setConfirmando(true)}>
        Capturar de novo
      </button>
    );
  }
  return (
    <div role="group" aria-label="Confirmar nova captura" className="grid gap-2 rounded-xl border bg-muted p-3 text-sm">
      <p>Refazer a captura do zero? As telas atuais ficam guardadas até a nova terminar.</p>
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={confirmar} className={`${BTN} border-primary bg-primary text-primary-foreground hover:bg-primary/90`}>
          {pending ? "Enviando…" : "Sim, capturar de novo"}
        </button>
        <button type="button" disabled={pending} onClick={() => setConfirmando(false)} className={BTN}>Não</button>
      </div>
      {erro && <span role="alert" className="text-xs text-destructive">{erro}</span>}
    </div>
  );
}
