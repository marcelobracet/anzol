import Link from "next/link";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { conteudoLabel, quandoLabel } from "@/features/ofertas/apresentacao";
import { AtualizarSozinho } from "@/features/ofertas/components/atualizar-sozinho";
import { ColetarForm } from "@/features/ofertas/components/coletar-form";
import { StatusPill } from "@/features/ofertas/components/pill";
import { ofertaService } from "@/features/ofertas/server";
import type { OfertaResumo } from "@/features/ofertas/types";

export const instant = false;

async function carregar(): Promise<{ ofertas: OfertaResumo[]; erro: boolean }> {
  try {
    return { ofertas: await ofertaService().listar(), erro: false };
  } catch (error) {
    // Ex.: migração 0019 ainda não aplicada.
    console.error("[ofertas] não consegui listar", String(error));
    return { ofertas: [], erro: true };
  }
}

const idCurto = (id: string) => (id.length > 9 ? `${id.slice(0, 4)}…${id.slice(-3)}` : id);

export default async function OfertasPage() {
  await requireStudioUser();
  const { ofertas, erro } = await carregar();
  const emAndamento = ofertas.some((o) => o.status === "na_fila" || o.status === "coletando");
  const agora = new Date();

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8 sm:px-8">
      <AtualizarSozinho ativo={emAndamento} />
      <nav aria-label="Caminho" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Quizzes</Link> / Ofertas
      </nav>
      <div>
        <h1 className="font-heading text-2xl font-bold">Ofertas</h1>
        <p className="text-sm text-muted-foreground">
          Material completo de ofertas do Swipe Offers: anúncios, arquivos do funil, links e o quiz capturado. Coleta sem IA, uma oferta por vez.
        </p>
      </div>

      <section className="grid gap-3 rounded-2xl border bg-card p-5">
        <ColetarForm />
      </section>

      {erro && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          Não consegui carregar as ofertas. A migração das ofertas já foi aplicada no banco?
        </p>
      )}

      <section className="rounded-2xl border bg-card p-5" aria-label="Ofertas coletadas">
        {ofertas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma oferta coletada ainda. Cole um link acima.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="p-2">Oferta</th>
                  <th className="p-2">Conteúdo</th>
                  <th className="p-2">Estado</th>
                  <th className="p-2">Quando</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {ofertas.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="p-2 py-3">
                      <strong>{o.titulo ?? `Oferta ${idCurto(o.fonteId)}`}</strong>
                      <div className="text-xs text-muted-foreground">Swipe Offers · {idCurto(o.fonteId)}</div>
                    </td>
                    <td className="p-2 py-3 text-xs text-muted-foreground">{conteudoLabel(o)}</td>
                    <td className="p-2 py-3">
                      <StatusPill status={o.status} />
                    </td>
                    <td className="p-2 py-3 text-xs tabular-nums text-muted-foreground">{quandoLabel(o.atualizadoEm, agora)}</td>
                    <td className="p-2 py-3 text-right">
                      <Link
                        href={`/ofertas/${o.id}`}
                        className="inline-flex h-9 items-center justify-center rounded-lg border bg-background px-3.5 text-sm font-medium transition-colors hover:bg-muted"
                      >
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
