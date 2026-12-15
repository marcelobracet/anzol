"use client";

import { useActionState } from "react";
import { enfileirarCapturaAction, type FormCapturaState } from "../actions";
import { IDIOMA_PADRAO, IDIOMAS_IMPORTACAO, LIMITES_PADRAO } from "../link";
import { BTN_PRI, INPUT, PANEL } from "./bits";

// Cola o link do quiz e enfileira a captura. Erros de validação voltam do servidor; a tela segue para o acompanhamento.
export function ImportarForm({ urlInicial }: { urlInicial?: string }) {
  const [state, action, pending] = useActionState<FormCapturaState, FormData>(enfileirarCapturaAction, null);
  const erro = state && !state.success ? state.error : null;
  return (
    <form action={action} className={`${PANEL} gap-5`} aria-label="Nova importação">
      <div className="grid gap-1.5">
        <label htmlFor="imp-url" className="text-sm font-semibold">Link do início do quiz</label>
        <input
          id="imp-url"
          name="url"
          type="url"
          required
          defaultValue={urlInicial}
          placeholder="https://exemplo.com/quiz"
          autoComplete="off"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? "imp-url-erro" : "imp-url-dica"}
          className={INPUT}
        />
        {erro ? (
          <p id="imp-url-erro" role="alert" className="text-xs text-destructive">{erro}</p>
        ) : (
          <p id="imp-url-dica" className="text-xs text-muted-foreground">Pode ser o link do quiz ou da primeira tela do funil de uma oferta. Abrimos como celular.</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor="imp-idioma" className="text-sm font-semibold">Idioma de destino</label>
          <select id="imp-idioma" name="idioma" defaultValue={IDIOMA_PADRAO} className={INPUT}>
            {IDIOMAS_IMPORTACAO.map((i) => <option key={i.valor} value={i.valor}>{i.rotulo}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">O texto só é traduzido na hora de criar o rascunho.</p>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="imp-nome" className="text-sm font-semibold">Nome interno <span className="font-normal text-muted-foreground">(opcional)</span></label>
          <input id="imp-nome" name="nome" type="text" maxLength={120} className={INPUT} />
          <p className="text-xs text-muted-foreground">Só aparece no Studio.</p>
        </div>
      </div>

      <details className="border-t pt-4">
        <summary className="cursor-pointer rounded text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Limites da captura</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {([
            ["maxTelas", "Máx. de telas", LIMITES_PADRAO.maxTelas],
            ["maxCaminhos", "Máx. de caminhos", LIMITES_PADRAO.maxCaminhos],
            ["maxArquivoMb", "Máx. por arquivo (MB)", LIMITES_PADRAO.maxArquivoMb],
          ] as const).map(([nome, rotulo, padrao]) => (
            <div key={nome} className="grid gap-1.5">
              <label htmlFor={`imp-${nome}`} className="text-sm font-semibold">{rotulo}</label>
              <input id={`imp-${nome}`} name={nome} type="number" inputMode="numeric" min={1} defaultValue={padrao} className={INPUT} />
            </div>
          ))}
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BTN_PRI}>{pending ? "Enviando…" : "Começar captura"}</button>
        <span className="text-xs text-muted-foreground">Leva de 1 a 5 minutos. Você pode sair da página.</span>
      </div>
    </form>
  );
}
