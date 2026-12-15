import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import {
  estadoDosPassos,
  haQuantoTempo,
  linkCurto,
  PASSOS,
  percentual,
  quandoLabel,
  STATUS_LABEL,
  tamanhoLabel,
} from "@/features/ofertas/apresentacao";
import { cancelarOfertaAction, recoletarOfertaAction } from "@/features/ofertas/actions";
import { AtualizarSozinho } from "@/features/ofertas/components/atualizar-sozinho";
import { AvisoSessao } from "@/features/ofertas/components/aviso-sessao";
import { Pill, PILL_AGORA, PILL_OK, PILL_PARADO } from "@/features/ofertas/components/pill";
import { linkDeDownload } from "@/features/ofertas/download";
import { ofertaService } from "@/features/ofertas/server";
import { MOTIVO_SESSAO_EXPIRADA, type ArquivoOferta, type OfertaDetalhe } from "@/features/ofertas/types";
import { cn } from "@/lib/utils";

export const instant = false;

const BTN = "inline-flex h-11 items-center justify-center rounded-[10px] border bg-card px-4 text-sm font-semibold transition-colors hover:bg-muted";
const BTN_PRI = "inline-flex h-11 items-center justify-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90";
const BTN_PEQ = "inline-flex h-9 items-center justify-center rounded-lg border bg-background px-3.5 text-sm font-medium transition-colors hover:bg-muted";
const PAINEL = "grid gap-3 rounded-2xl border bg-card p-5";

const TIPO_ROTULO: Record<string, string> = { video: "VÍDEO", imagem: "IMG", audio: "ÁUDIO", documento: "DOC", outro: "ARQ" };

export default async function OfertaPage({ params }: PageProps<"/studio/ofertas/[id]">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const oferta = await ofertaService().buscar(id);
  if (!oferta) notFound();

  const andando = oferta.status === "na_fila" || oferta.status === "coletando";
  const sessaoExpirou = oferta.status === "parou" && oferta.motivo === MOTIVO_SESSAO_EXPIRADA;
  const titulo = oferta.titulo ?? `Oferta ${oferta.fonteId}`;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8 sm:px-8">
      <AtualizarSozinho ativo={andando} />
      <nav aria-label="Caminho" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Quizzes</Link> /{" "}
        <Link href="/ofertas" className="hover:text-foreground">Ofertas</Link> / {andando ? "Coletando" : titulo}
      </nav>
      {andando || sessaoExpirou ? (
        <Coletando oferta={oferta} titulo={titulo} sessaoExpirou={sessaoExpirou} />
      ) : (
        <Ficha oferta={oferta} titulo={titulo} />
      )}
    </div>
  );
}

function Coletando({ oferta, titulo, sessaoExpirou }: { oferta: OfertaDetalhe; titulo: string; sessaoExpirou: boolean }) {
  const { progresso } = oferta;
  const estados = estadoDosPassos(oferta.status, progresso.passo);
  const pct = percentual(progresso.arquivosFeitos, progresso.arquivosTotal);
  const links = ["funilUrl", "checkoutUrl", "libraryUrl"].filter((k) => oferta.links[k as keyof typeof oferta.links]).length;
  const dica = (i: number): string => {
    if (estados[i] === "esperando") return oferta.status === "na_fila" && i === 0 ? "na fila" : "";
    switch (PASSOS[i].passo) {
      case "abrir": return estados[i] === "parou" && sessaoExpirou ? "o Swipe Offers pediu login" : "";
      case "ler": return progresso.arquivosTotal !== undefined ? `${progresso.arquivosTotal} arquivos, ${links} links` : "";
      case "baixar": return progresso.arquivosTotal ? `${progresso.arquivosFeitos ?? 0} de ${progresso.arquivosTotal} · ${tamanhoLabel(progresso.bytesBaixados ?? 0)}` : "";
      case "captura": return estados[i] === "feito" ? "na fila" : "";
      default: return "";
    }
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grow">
          <h1 className="font-heading text-2xl font-bold">
            {sessaoExpirou ? "Parou" : oferta.status === "na_fila" ? "Na fila" : "Coletando"} · {titulo}
          </h1>
          <p className="text-sm text-muted-foreground">
            {oferta.status === "na_fila"
              ? "Esperando um worker livre · pode fechar esta página"
              : `${oferta.worker ? `Worker ${oferta.worker} · ` : ""}começou ${haQuantoTempo(oferta.pegoEm)}${sessaoExpirou ? "" : " · pode fechar esta página"}`}
          </p>
        </div>
        <form action={cancelarOfertaAction.bind(null, oferta.id)}>
          <button type="submit" className={BTN}>Cancelar</button>
        </form>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_clamp(300px,26vw,380px)]">
        <section className={PAINEL} aria-label="Passos da coleta">
          <ol className="m-0 list-none p-0">
            {PASSOS.map((p, i) => (
              <li key={p.passo} className="flex gap-3.5 border-t py-3.5 first:border-t-0">
                <span className="flex grow flex-col">
                  <strong>{p.titulo}</strong>
                  <span className="text-xs text-muted-foreground">{dica(i)}</span>
                </span>
                {estados[i] === "feito" && <Pill className={PILL_OK}>Feito</Pill>}
                {estados[i] === "agora" && <Pill className={PILL_AGORA}>Agora</Pill>}
                {estados[i] === "parou" && <Pill className={PILL_PARADO}>Parou</Pill>}
                {estados[i] === "esperando" && <Pill className="bg-muted text-muted-foreground">Esperando</Pill>}
              </li>
            ))}
          </ol>
          <div
            role="progressbar"
            aria-label="Progresso do download"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        </section>
        <AvisoSessao expirou={sessaoExpirou} />
      </div>
    </>
  );
}

function Ficha({ oferta, titulo }: { oferta: OfertaDetalhe; titulo: string }) {
  const pastas = new Map<string, ArquivoOferta[]>();
  for (const a of oferta.arquivos) pastas.set(a.pasta, [...(pastas.get(a.pasta) ?? []), a]);
  // ADS primeiro, FUNIL depois, as outras em ordem alfabética.
  const ordem = [...pastas.keys()].sort((a, b) => peso(a) - peso(b) || a.localeCompare(b, "pt-BR"));
  const baixados = oferta.arquivos.filter((a) => a.status === "ok").length;
  const { links, captura } = oferta;
  const limpou = links.funilUrlOriginal && links.funilUrl && links.funilUrlOriginal !== links.funilUrl;
  const capturado = captura && (captura.status === "pronta" || captura.status === "parou_no_limite");

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grow">
          <h1 className="font-heading text-2xl font-bold">{titulo}</h1>
          <p className="text-sm text-muted-foreground">
            {oferta.status === "pronta"
              ? `Coletada ${quandoLabel(oferta.atualizadoEm).toLowerCase()} do Swipe Offers · ${baixados} ${baixados === 1 ? "arquivo" : "arquivos"} · ${tamanhoLabel(oferta.totalBytes)}`
              : `${STATUS_LABEL[oferta.status]} · ${baixados} ${baixados === 1 ? "arquivo baixado" : "arquivos baixados"}`}
          </p>
        </div>
        <form action={recoletarOfertaAction.bind(null, oferta.id)}>
          <button type="submit" className={BTN}>Coletar de novo</button>
        </form>
        <button type="button" disabled title="Em breve: por ora baixe os arquivos um a um" className={cn(BTN_PRI, "cursor-not-allowed opacity-50")}>
          Baixar tudo (.zip)
        </button>
      </div>

      {(oferta.status === "falhou" || oferta.status === "cancelada" || oferta.avisos.length > 0) && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          {oferta.status === "falhou" && <p><strong>A coleta falhou:</strong> {oferta.motivo ?? "motivo desconhecido"}</p>}
          {oferta.status === "cancelada" && <p>A coleta foi cancelada.</p>}
          {oferta.avisos.map((a) => (
            <p key={a}>{a}</p>
          ))}
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_clamp(300px,25vw,360px)]">
        <div className="grid gap-4">
          {ordem.length === 0 && <p className="text-sm text-muted-foreground">Nenhum arquivo registrado.</p>}
          {ordem.map((pasta) => {
            const arquivos = pastas.get(pasta)!;
            return (
              <section key={pasta} className={cn(PAINEL, "gap-2.5")} aria-label={`Pasta ${pasta}`}>
                <div className="flex items-center gap-2.5">
                  <h2 className="font-heading text-lg font-bold">{rotuloPasta(pasta)}</h2>
                  <span className="text-xs text-muted-foreground">{arquivos.length} {arquivos.length === 1 ? "arquivo" : "arquivos"}</span>
                  <span className="grow" />
                  <button type="button" disabled title="Em breve" className={cn(BTN_PEQ, "cursor-not-allowed opacity-50")}>
                    Baixar pasta (.zip)
                  </button>
                </div>
                <ul className="m-0 grid list-none gap-2 p-0">
                  {arquivos.map((a) => {
                    const href = a.status === "ok" ? linkDeDownload(a.chave) : null;
                    return (
                      <li key={a.id} className="flex items-center gap-3 rounded-[10px] border bg-card px-3 py-2.5">
                        <span className="grid h-10 w-14 shrink-0 place-items-center rounded-lg bg-muted text-[11px] text-muted-foreground">
                          {TIPO_ROTULO[a.tipo] ?? "ARQ"}
                        </span>
                        <span className="flex min-w-0 grow flex-col">
                          <strong className="truncate font-medium">{a.nome}</strong>
                          <span className="text-xs text-muted-foreground">
                            {a.status === "ok" ? `${a.tipo} · ${tamanhoLabel(a.bytes)}` : `Não baixou: ${a.erro ?? "erro desconhecido"}`}
                          </span>
                        </span>
                        {href ? (
                          <a href={href} download={a.nome} className={BTN_PEQ}>Baixar</a>
                        ) : (
                          <span className="text-xs text-muted-foreground" title="O arquivo está no armazenamento do worker, sem link de download neste ambiente">
                            Indisponível
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        <aside className="grid gap-4">
          <section className={cn(PAINEL, "gap-1")}>
            <h2 className="font-heading text-lg font-bold">Links</h2>
            <BlocoLink rotulo="Funil" valor={linkCurto(links.funilUrl)} dica={limpou ? "Parâmetros de rastreio removidos" : undefined} />
            {links.checkoutUrl && <BlocoLink rotulo="Checkout" valor={linkCurto(links.checkoutUrl)} />}
            {(links.libraryUrlCanonica || links.libraryUrl) && (
              <BlocoLink
                rotulo="Biblioteca de anúncios"
                valor={`facebook.com/ads/library${links.libraryPageId ? ` · página ${links.libraryPageId}` : ""}`}
                abrir={links.libraryUrlCanonica ?? links.libraryUrl ?? undefined}
              />
            )}
            {!links.funilUrl && !links.checkoutUrl && !links.libraryUrl && <p className="text-sm text-muted-foreground">Nenhum link nesta oferta.</p>}
          </section>

          <section className={cn(PAINEL, "gap-2.5")}>
            <h2 className="font-heading text-lg font-bold">Quiz</h2>
            {!captura ? (
              <span className="text-sm text-muted-foreground">{links.funilUrl ? "A captura do funil não foi enfileirada." : "Esta oferta não tem link de funil."}</span>
            ) : capturado ? (
              <>
                <Pill className={cn(PILL_OK, "self-start")}>Capturado{captura.telas !== null ? ` · ${captura.telas} telas` : ""}</Pill>
                {captura.avisos.length > 0 && <span className="text-xs text-muted-foreground">{captura.avisos[0]}</span>}
                {captura.quizId ? (
                  <Link href={`/quizzes/${captura.quizId}`} className={BTN}>Abrir o quiz importado</Link>
                ) : (
                  <Link href={`/importar?captura=${captura.id}`} className={BTN_PRI}>Importar para o Anzol</Link>
                )}
              </>
            ) : captura.status === "falhou" || captura.status === "cancelada" ? (
              <Pill className="self-start bg-destructive/10 text-destructive">Captura {captura.status === "falhou" ? "falhou" : "cancelada"}</Pill>
            ) : (
              <Pill className={cn(PILL_AGORA, "self-start")}>Capturando o quiz…</Pill>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

const peso = (pasta: string) => (pasta.toUpperCase() === "ADS" ? 0 : pasta.toUpperCase() === "FUNIL" ? 1 : 2);
const rotuloPasta = (pasta: string) => (pasta.toUpperCase() === "ADS" ? "Anúncios" : pasta.toUpperCase() === "FUNIL" ? "Funil" : pasta);

function BlocoLink({ rotulo, valor, dica, abrir }: { rotulo: string; valor: string; dica?: string; abrir?: string }) {
  return (
    <div className="grid gap-0.5 border-t py-2.5 first:border-t-0">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</span>
      <span className="break-all text-sm">{valor || "—"}</span>
      {dica && <span className="text-xs text-muted-foreground">{dica}</span>}
      {abrir && /^https:\/\//.test(abrir) && (
        <a href={abrir} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Abrir</a>
      )}
    </div>
  );
}
