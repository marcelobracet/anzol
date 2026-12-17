import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { AtualizarSozinho } from "@/features/ofertas/components/atualizar-sozinho";
import { capturaPronta, ehIdCaptura, emAndamento, tempoDecorrido, tipoAoVivo } from "@/features/importacao/apresentacao";
import { Aviso, BTN, Cabecalho, PANEL, StatusCapturaPill } from "@/features/importacao/components/bits";
import { TelaPhone } from "@/features/importacao/components/tela-phone";
import { lerCaptura } from "@/features/importacao/copiar";
import { enderecoCurto } from "@/features/importacao/link";
import { capturaRepository, filaCapturas } from "@/features/importacao/server";
import { corSegura, destinoRotulo, midiasDaTela, motivoSemPrint, printComLink } from "@/features/importacao/telas";
import { Pill, PILL_AGORA, PILL_OK, PILL_PARADO } from "@/features/ofertas/components/pill";
import { tamanhoLabel } from "@/features/ofertas/apresentacao";
import { cn } from "@/lib/utils";

export const instant = false;
export const metadata = { title: "Tela capturada · Anzol Studio" };

const TOM_PILL = { andando: PILL_AGORA, erro: "bg-destructive/10 text-destructive", aviso: PILL_PARADO } as const;

export default async function TelaGrandePage({ params }: PageProps<"/studio/importar/[capturaId]/telas/[n]">) {
  await requireStudioUser();
  const { capturaId, n } = await params;
  const numero = Number(n);
  if (!ehIdCaptura(capturaId) || !Number.isInteger(numero) || numero < 1) notFound();
  await connection(); // a hora muda a cada pedido
  const agora = new Date();
  const fila = filaCapturas();
  const linha = await fila.buscar(capturaId);
  if (!linha) notFound();
  const telas = await fila.telas(capturaId);
  const atual = telas.find((t) => t.ordem === numero - 1);
  const andando = emAndamento(linha.status);
  if (!atual) {
    if (!andando) notFound();
    return (
      <>
        <AtualizarSozinho ativo cadaMs={3000} />
        <Cabecalho atual={2} />
        <div className="mx-auto grid max-w-3xl gap-4 px-4 py-8 sm:px-8">
          <h1 className="font-heading text-2xl font-bold">Lendo a tela {numero}…</h1>
          <p role="status" className="text-sm text-muted-foreground">Esta página se atualiza sozinha quando a tela chegar.</p>
          <div><Link href={`/importar/${capturaId}`} className={BTN}>Voltar às telas</Link></div>
        </div>
      </>
    );
  }

  // Tipo, tamanho e "baixada" das mídias só existem no captura.json, que a captura pronta grava.
  const lida = capturaPronta(linha.status) ? await lerCaptura(capturaRepository(), capturaId) : null;
  const midias = midiasDaTela(atual.tela, lida?.success ? lida.data.dados : null);
  const motivo = motivoSemPrint(atual.tela, atual.printUrl, andando);
  const base = `/importar/${capturaId}`;
  const anterior = telas.find((t) => t.ordem === numero - 2);
  const proxima = telas.find((t) => t.ordem === numero);
  const { tela } = atual;
  const titulo = (tela.textos[0] ?? tela.titulo ?? "").trim() || `Tela ${numero}`;
  const total = Math.max(telas.length, linha.contagens.telas ?? 0);

  return (
    <>
      <AtualizarSozinho ativo={andando} cadaMs={3000} />
      <Cabecalho atual={andando ? 2 : 3} />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label="Caminho" className="grow text-sm text-muted-foreground">
            <Link href={base} className="hover:text-foreground">Captura de {enderecoCurto(linha.url)}</Link> / Tela {numero}
          </nav>
          {anterior ? <Link href={`${base}/telas/${numero - 1}`} className={cn(BTN, "h-9")}>← Tela anterior</Link> : null}
          {proxima ? <Link href={`${base}/telas/${numero + 1}`} className={cn(BTN, "h-9")}>Próxima tela →</Link> : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 grow basis-72">
            <h1 className="break-words font-heading text-2xl font-bold">Tela {numero} de {total}{tipoAoVivo(tela) ? ` · ${tipoAoVivo(tela)}` : ""}</h1>
            <p className="break-all text-sm text-muted-foreground">{tela.url || enderecoCurto(linha.url)}{linha.worker ? ` · worker ${linha.worker}` : ""}</p>
          </div>
          {motivo ? <Pill className={TOM_PILL[motivo.tom]}>{motivo.rotulo}</Pill> : <Pill className={PILL_OK}>Print guardado</Pill>}
          <StatusCapturaPill status={linha.status} rotulo={andando ? `● Capturando · ${tempoDecorrido(linha.pegoEm ?? linha.criadoEm, agora)}` : undefined} />
        </div>

        {andando && (
          <Aviso role="status">
            <strong>Capturando agora.</strong> {telas.length} telas lidas até aqui. Esta página se atualiza sozinha e as telas novas entram na faixa abaixo.
          </Aviso>
        )}

        <section className={PANEL} aria-label="Todas as telas">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-heading text-base font-bold">Telas</h2>
            <span className="text-xs text-muted-foreground">Clique para abrir em tamanho grande</span>
          </div>
          <ol className="m-0 flex list-none gap-3 overflow-x-auto p-0 pb-1">
            {telas.map((t) => (
              <TelaPhone key={t.ordem} numero={t.ordem + 1} tela={t.tela} printUrl={t.printUrl} capturaAndando={andando} href={`${base}/telas/${t.ordem + 1}`} tipo={t.ordem === numero - 1 ? "● esta" : undefined} />
            ))}
          </ol>
        </section>

        <div className="flex flex-wrap items-start gap-5">
          <section aria-label="Print da tela" className="grid w-full max-w-[440px] gap-2.5">
            {printComLink(atual.printUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- print vindo do R2
              <img src={atual.printUrl} alt={`Print da tela ${numero}: ${titulo}`} className="w-full rounded-[28px] border bg-card" />
            ) : (
              <div role="img" aria-label={`Sem print da tela ${numero}`} className="grid min-h-[420px] place-content-center gap-3 rounded-[28px] border border-dashed bg-card p-8 text-center">
                <span aria-hidden="true" className="text-3xl text-muted-foreground">⊘</span>
                <strong className="font-heading text-lg">Sem print desta tela</strong>
                <p className="max-w-xs text-sm text-muted-foreground">{motivo?.texto}</p>
                {linha.worker && <p className="text-xs text-muted-foreground">Worker: {linha.worker}</p>}
              </div>
            )}
            {printComLink(atual.printUrl) && <a href={atual.printUrl} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">Abrir o print em outra aba</a>}
          </section>

          <div className="grid min-w-0 grow basis-96 gap-4">
            <section className={PANEL} aria-label="Textos">
              <h2 className="font-heading text-base font-bold">Textos <span className="text-xs font-normal text-muted-foreground">em ordem de leitura</span></h2>
              {tela.textos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum texto lido nesta tela.</p> : (
                <ol className="m-0 grid list-none gap-1.5 p-0">
                  {tela.textos.map((t, i) => (
                    <li key={i} className="flex gap-3 rounded-[10px] border px-3 py-2.5"><span className="w-5 text-[11px] font-semibold text-muted-foreground">{i + 1}</span><span className="min-w-0 break-words">{t}</span></li>
                  ))}
                </ol>
              )}
            </section>

            <section className={PANEL} aria-label="Botões e opções">
              <h2 className="font-heading text-base font-bold">Botões e opções</h2>
              {tela.clicaveis.length === 0 ? <p className="text-sm text-muted-foreground">Nada para clicar nesta tela.</p> : (
                <ul className="m-0 grid list-none gap-1.5 p-0">
                  {tela.clicaveis.map((c, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-[10px] border px-3 py-2.5"><span className="min-w-0 grow break-words">{c.rotulo}</span><span className="shrink-0 rounded-md bg-muted px-1.5 py-px font-mono text-[11px] font-semibold">{destinoRotulo(c.destino)}</span></li>
                  ))}
                </ul>
              )}
            </section>

            <section className={PANEL} aria-label="Mídias">
              <h2 className="font-heading text-base font-bold">
                Mídias {midias.length > 0 && lida?.success && <span className="text-xs font-normal text-muted-foreground">{midias.filter((m) => m.baixada).length} de {midias.length} baixadas</span>}
              </h2>
              {midias.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma imagem, GIF ou vídeo nesta tela.</p> : (
                <ul className="m-0 grid list-none gap-1.5 p-0">
                  {midias.map((m) => (
                    <li key={m.url} className="flex items-center gap-3 rounded-[10px] border px-3 py-2.5">
                      <span className="grid h-10 w-14 shrink-0 place-items-center rounded-lg bg-muted text-[11px] uppercase text-muted-foreground">{m.tipo ?? "mídia"}</span>
                      <span className="grid min-w-0 grow">
                        <strong className="truncate font-medium">{m.nome}</strong>
                        <span className="text-xs text-muted-foreground">{m.bytes ? tamanhoLabel(m.bytes) : "tamanho desconhecido"}</span>
                        {m.baixada === false && <span className="text-xs text-destructive">Não baixada. O worker não guarda o motivo ainda.</span>}
                      </span>
                      {m.baixada === true && <Pill className={PILL_OK}>Baixada</Pill>}
                      {m.baixada === false && <Pill className="bg-destructive/10 text-destructive">Não baixada</Pill>}
                      {m.baixada === null && <Pill className="bg-muted text-muted-foreground">Conferir ao terminar</Pill>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={PANEL} aria-label="Campos, cores e fontes">
              <h2 className="font-heading text-base font-bold">Campos, cores e fontes</h2>
              {tela.campos.length === 0
                ? <p className="text-sm text-muted-foreground">Nenhum campo de formulário nesta tela.</p>
                : <ul className="m-0 grid list-none gap-1.5 p-0">{tela.campos.map((c, i) => (
                    <li key={i} className="rounded-[10px] border px-3 py-2 text-sm">{c.nome || c.placeholder || c.tag} <span className="text-xs text-muted-foreground">· {c.tipo}{c.obrigatorio ? " · obrigatório" : ""}</span></li>
                  ))}</ul>}
              <div className="flex flex-wrap items-center gap-2">
                {tela.cores.filter(corSegura).map((c) => <span key={c} role="img" aria-label={`Cor ${c}`} title={c} className="size-[22px] rounded-md border" style={{ background: c }} />)}
                {tela.fontes.length > 0 && <span className="text-xs text-muted-foreground">{tela.fontes.join(", ")}</span>}
                {tela.cores.length === 0 && tela.fontes.length === 0 && <span className="text-xs text-muted-foreground">Sem cores nem fontes lidas.</span>}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
