import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { quandoLabel } from "@/features/ofertas/apresentacao";
import { AtualizarSozinho } from "@/features/ofertas/components/atualizar-sozinho";
import { avisoDoWorker, ehIdCaptura, emAndamento, STATUS_LABEL } from "@/features/importacao/apresentacao";
import { Aviso, Cabecalho, StatusCapturaPill } from "@/features/importacao/components/bits";
import { ImportarForm } from "@/features/importacao/components/importar-form";
import type { CapturaLinha } from "@/features/importacao/fila";
import { enderecoCurto, validarLinkFunil } from "@/features/importacao/link";
import { filaCapturas } from "@/features/importacao/server";

export const instant = false;
export const metadata = { title: "Importar funil · Anzol Studio" };

async function carregarRecentes(): Promise<{ lista: CapturaLinha[]; erro: boolean }> {
  try {
    return { lista: await filaCapturas().listar(8), erro: false };
  } catch (error) {
    // Ex.: migração 0016 ainda não aplicada.
    console.error("[importar] não consegui listar as capturas", String(error));
    return { lista: [], erro: true };
  }
}

export default async function ImportarPage({ searchParams }: PageProps<"/studio/importar">) {
  await requireStudioUser();
  const sp = await searchParams;

  // Vindo do botão "Importar para o Anzol" da ficha da oferta: /importar?captura=<id>.
  const pedida = Array.isArray(sp.captura) ? sp.captura[0] : sp.captura;
  let capturaNaoEncontrada = false;
  if (pedida !== undefined) {
    if (ehIdCaptura(pedida)) {
      let achou = false;
      try {
        achou = (await filaCapturas().buscar(pedida)) !== null;
      } catch (error) {
        console.error("[importar] não consegui abrir a captura", String(error));
      }
      if (achou) redirect(`/importar/${pedida}`);
    }
    capturaNaoEncontrada = true;
  }

  const urlParam = Array.isArray(sp.url) ? sp.url[0] : sp.url;
  const urlInicial = urlParam && validarLinkFunil(urlParam).success ? urlParam : undefined;
  const { lista, erro } = await carregarRecentes();
  const agora = new Date();
  const andando = lista.some((c) => emAndamento(c.status));
  const parada = lista.some((c) => avisoDoWorker(c, agora)?.tipo === "fila_parada");

  return (
    <>
      <AtualizarSozinho ativo={andando} />
      <Cabecalho atual={1} />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div>
          <h1 className="font-heading text-2xl font-bold">Importar funil de um link</h1>
          <p className="text-sm text-muted-foreground">
            Cole o link da primeira tela do quiz. O Anzol percorre todas as etapas e monta um rascunho igual, já no idioma escolhido.
          </p>
        </div>

        {capturaNaoEncontrada && (
          <Aviso tom="erro" role="alert">Não encontrei a captura do link. Ela pode ter sido apagada; cole o link do quiz para capturar de novo.</Aviso>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ImportarForm urlInicial={urlInicial} />

          <aside className="grid gap-4">
            <div className="grid gap-2 rounded-xl border bg-muted px-3.5 py-3 text-sm">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">O que a captura faz</span>
              <ul className="m-0 grid list-disc gap-1 pl-4.5">
                <li>Percorre todos os caminhos de resposta</li>
                <li>Guarda textos, opções, imagens, GIFs, animações e um print por tela</li>
                <li>Para no formulário de e-mail ou telefone, sem enviar nada</li>
                <li>Não entra no checkout e descarta links de pagamento e Pixel</li>
              </ul>
            </div>

            <section className="grid gap-3 rounded-2xl border bg-card p-5" aria-label="Importações recentes">
              <h2 className="font-heading text-base font-bold">Importações recentes</h2>
              {erro ? (
                <p role="alert" className="text-sm text-destructive">Não consegui carregar as importações. A migração das capturas já foi aplicada no banco?</p>
              ) : lista.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma importação ainda. Cole um link ao lado para começar.</p>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {lista.map((c, i) => (
                    <li key={c.id} className={i > 0 ? "border-t pt-3" : ""}>
                      <Link href={`/importar/${c.id}`} className="grid gap-1 rounded-md hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="truncate font-semibold">{c.nomeInterno ?? enderecoCurto(c.url)}</span>
                        <span className="flex flex-wrap items-center gap-2">
                          <StatusCapturaPill status={c.status} rotulo={c.status === "pronta" && c.quizId ? "Rascunho criado" : STATUS_LABEL[c.status]} />
                          <span className="text-xs text-muted-foreground">
                            {c.contagens.telas ? `${c.contagens.telas} telas · ` : ""}{c.idioma ?? "sem idioma"} · {quandoLabel(c.criadoEm, agora)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {parada && (
                <Aviso role="status">
                  Há captura esperando na fila há alguns minutos. O worker de captura pode estar parado.
                </Aviso>
              )}
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
