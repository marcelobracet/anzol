"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelarCapturaAction } from "../actions";
import { BTN } from "./bits";

export function CancelarBotao({ capturaId, rotulo = "Parar captura" }: { capturaId: string; rotulo?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className="grid gap-1">
      <button
        type="button"
        disabled={pending}
        className={`${BTN} text-destructive`}
        onClick={() =>
          start(async () => {
            setErro(null);
            const r = await cancelarCapturaAction(capturaId);
            if (!r.success) setErro(r.error);
            else router.refresh();
          })
        }
      >
        {pending ? "Parando…" : rotulo}
      </button>
      {erro && <span role="alert" className="text-xs text-destructive">{erro}</span>}
    </span>
  );
}
