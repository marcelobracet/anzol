import Link from "next/link";
import type { Tela } from "../captura";
import { motivoSemPrint, printComLink } from "../telas";

/**
 * Miniatura de uma tela capturada, no tamanho de um celular pequeno. Com print, mostra o print; sem ele,
 * o texto e as opções e um selo com o motivo. Com `href`, abre a tela em tamanho grande.
 */
export function TelaPhone({
  numero, tela, tipo, href, printUrl = null, capturaAndando = false,
}: { numero: number; tela: Tela; tipo?: string; href?: string; printUrl?: string | null; capturaAndando?: boolean }) {
  const titulo = (tela.textos[0] ?? tela.titulo ?? "").trim() || `Tela ${numero}`;
  const opcoes = tela.clicaveis.filter((c) => c.destino === "interno").slice(0, 4);
  const motivo = motivoSemPrint(tela, printUrl, capturaAndando);
  const corpo = printComLink(printUrl) ? (
    // eslint-disable-next-line @next/next/no-img-element -- print vindo do R2, tamanho fixo
    <img src={printUrl} alt="" className="size-full object-cover object-top" loading="lazy" />
  ) : (
    <div className="flex size-full flex-col gap-2 px-3 py-4">
      <span aria-hidden="true" className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Tela {numero}</span>
      <span aria-hidden="true" className="line-clamp-4 font-heading text-[13px] font-bold leading-[17px]">{titulo}</span>
      {opcoes.map((o, i) => (
        <span key={i} aria-hidden="true" className="line-clamp-2 rounded-lg border px-2 py-1.5 text-[11px] leading-[14px]">{o.rotulo}</span>
      ))}
      {motivo && (
        <span aria-hidden="true" className="mt-auto rounded-md bg-muted px-1.5 py-1 text-center text-[10px] font-semibold text-muted-foreground">{motivo.rotulo}</span>
      )}
    </div>
  );
  const rotuloImg = `Tela ${numero}: ${titulo}${tipo ? ` (${tipo})` : ""}${motivo ? `. ${motivo.rotulo}` : ""}`;
  const quadro = (
    <div role="img" aria-label={rotuloImg} className="h-[300px] w-[150px] overflow-hidden rounded-[22px] border bg-card">
      {corpo}
    </div>
  );
  return (
    <li className="grid gap-1.5">
      {href ? <Link href={href} className="rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{quadro}</Link> : quadro}
      {tipo && <span className="text-xs text-muted-foreground">{tipo}</span>}
    </li>
  );
}
