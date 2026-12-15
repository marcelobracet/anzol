import type { Tela } from "../captura";

/** Miniatura de uma tela capturada: só o texto e as opções, no tamanho de um celular pequeno. */
export function TelaPhone({ numero, tela, tipo }: { numero: number; tela: Tela; tipo?: string }) {
  const titulo = (tela.textos[0] ?? tela.titulo ?? "").trim() || `Tela ${numero}`;
  const opcoes = tela.clicaveis.filter((c) => c.destino === "interno").slice(0, 4);
  const temMidia = tela.midias.length > 0;
  return (
    <li className="grid gap-1.5">
      <div
        role="img"
        aria-label={`Tela ${numero}: ${titulo}${tipo ? ` (${tipo})` : ""}`}
        className="flex h-[300px] w-[150px] flex-col gap-2 overflow-hidden rounded-[22px] border bg-card px-3 py-4"
      >
        <span aria-hidden="true" className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Tela {numero}</span>
        {temMidia && (
          <span aria-hidden="true" className="flex h-[70px] shrink-0 items-center justify-center rounded-lg bg-muted text-[10px] text-muted-foreground">
            imagem
          </span>
        )}
        <span aria-hidden="true" className="line-clamp-4 font-heading text-[13px] font-bold leading-[17px]">{titulo}</span>
        {opcoes.map((o, i) => (
          <span key={i} aria-hidden="true" className="line-clamp-2 rounded-lg border px-2 py-1.5 text-[11px] leading-[14px]">{o.rotulo}</span>
        ))}
      </div>
      {tipo && <span className="text-xs text-muted-foreground">{tipo}</span>}
    </li>
  );
}
