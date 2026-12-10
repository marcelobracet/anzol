"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { aceitarItensAction, desfazerAction, recusarItensAction } from "../actions";
import { plural } from "../apresentacao";
import type { Decisao } from "../service";

type Resposta = { tipo: "ok" | "erro"; texto: string } | null;

/** Mensagem curta do que aconteceu depois de aceitar. */
export function textoDaDecisao(d: Decisao): string {
  const partes: string[] = [];
  if (d.aplicados.length) partes.push(`${plural(d.aplicados.length, "mudança aplicada", "mudanças aplicadas")} ao rascunho`);
  if (d.obsoletos.length) partes.push(`${plural(d.obsoletos.length, "item ficou obsoleto", "itens ficaram obsoletos")} (mudaram no Studio depois da proposta)`);
  return partes.join(". ") || "Pronto";
}

function Mensagem({ resposta }: { resposta: Resposta }) {
  return (
    <p role={resposta?.tipo === "erro" ? "alert" : "status"} className={resposta ? `text-sm ${resposta.tipo === "erro" ? "text-destructive" : "text-muted-foreground"}` : "sr-only"}>
      {resposta?.texto}
    </p>
  );
}

/** Aceitar e recusar de um item. */
export function ItemBotoes({ propostaId, itemId, rotulo }: { propostaId: string; itemId: string; rotulo: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [resposta, setResposta] = useState<Resposta>(null);

  function decidir(qual: "aceitar" | "recusar") {
    start(async () => {
      const r = await (qual === "aceitar" ? aceitarItensAction : recusarItensAction)(propostaId, [itemId]);
      setResposta(r.success ? null : { tipo: "erro", texto: r.error });
      if (r.success) router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-9 px-3.5" disabled={pending} onClick={() => decidir("recusar")} aria-label={`Recusar: ${rotulo}`}>
          Recusar
        </Button>
        <Button type="button" className="h-9 px-3.5" disabled={pending} onClick={() => decidir("aceitar")} aria-label={`Aceitar: ${rotulo}`}>
          Aceitar
        </Button>
      </div>
      <Mensagem resposta={resposta} />
    </div>
  );
}

/** "Recusar tudo" (pede confirmação, porque a recusa é final) e "Aceitar N de M". */
export function TopoBotoes({ propostaId, pendentes, total }: { propostaId: string; pendentes: number; total: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [resposta, setResposta] = useState<Resposta>(null);
  const [confirmando, setConfirmando] = useState(false);

  function aceitar() {
    start(async () => {
      const r = await aceitarItensAction(propostaId);
      setResposta(r.success ? { tipo: "ok", texto: textoDaDecisao(r.data) } : { tipo: "erro", texto: r.error });
      if (r.success) router.refresh();
    });
  }

  function recusar() {
    start(async () => {
      const r = await recusarItensAction(propostaId);
      setConfirmando(false);
      setResposta(r.success ? null : { tipo: "erro", texto: r.error });
      if (r.success) router.refresh();
    });
  }

  if (pendentes === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {confirmando ? (
          <>
            <span className="text-sm text-muted-foreground">Recusar {plural(pendentes, "item", "itens")} de uma vez?</span>
            <Button type="button" variant="destructive" className="h-10 px-4" disabled={pending} onClick={recusar}>
              Sim, recusar tudo
            </Button>
            <Button type="button" variant="outline" className="h-10 px-4" disabled={pending} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="outline" className="h-10 px-4" disabled={pending} onClick={() => setConfirmando(true)}>
              Recusar tudo
            </Button>
            <Button type="button" className="h-10 px-4" disabled={pending} onClick={aceitar}>
              Aceitar {pendentes} de {total}
            </Button>
          </>
        )}
      </div>
      <Mensagem resposta={resposta} />
    </div>
  );
}

/** Desfazer uma entrada do histórico; cria uma revisão nova, depois de uma confirmação. */
export function DesfazerBotao({ entradaId, resumo }: { entradaId: string; resumo: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [resposta, setResposta] = useState<Resposta>(null);
  const [confirmando, setConfirmando] = useState(false);

  function desfazer() {
    start(async () => {
      const r = await desfazerAction(entradaId);
      setConfirmando(false);
      if (!r.success) return setResposta({ tipo: "erro", texto: r.error });
      const ignorados = r.data.ignorados.length;
      setResposta({
        tipo: "ok",
        texto: `Desfeito na revisão ${r.data.quiz.draftRevision}.${ignorados ? ` ${plural(ignorados, "mudança ficou", "mudanças ficaram")} de fora porque ${ignorados === 1 ? "foi alterada" : "foram alteradas"} depois.` : ""}`,
      });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {confirmando ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="destructive" className="h-9 px-3.5" disabled={pending} onClick={desfazer}>
            Confirmar desfazer
          </Button>
          <Button type="button" variant="outline" className="h-9 px-3.5" disabled={pending} onClick={() => setConfirmando(false)}>
            Cancelar
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" className="h-9 px-3.5" disabled={pending} onClick={() => setConfirmando(true)} aria-label={`Desfazer: ${resumo}`}>
          Desfazer
        </Button>
      )}
      <Mensagem resposta={resposta} />
    </div>
  );
}
