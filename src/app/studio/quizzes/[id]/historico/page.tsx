import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import {
  filtrarEventos,
  filtroParaQuery,
  lerFiltroHistorico,
  montarLinhaDoTempo,
  nomesDasEtapas,
  pessoasDoHistorico,
  podeDesfazer,
  quandoLabel,
  type EventoTempo,
  type FiltroHistorico,
} from "@/features/propostas/apresentacao";
import { DesfazerBotao } from "@/features/propostas/components/decisao-botoes";
import { ItemDiff } from "@/features/propostas/components/item-diff";
import { propostaService } from "@/features/propostas/server";
import type { HistoricoEntrada, HistoricoResumo, PropostaResumo } from "@/features/propostas/types";
import { diffItens } from "@/features/propostas/units";
import { quizService } from "@/features/quiz/server";

export const instant = false;

const LIMITE = 50;

async function carregar(quizId: string) {
  try {
    const [entradas, propostas, versoes] = await Promise.all([
      propostaService().listarHistorico(quizId, LIMITE),
      propostaService().listar(quizId),
      quizService().listVersions(quizId),
    ]);
    return { entradas, propostas, versoes, erro: false };
  } catch (error) {
    console.error("[historico] não consegui carregar", String(error));
    return { entradas: [] as HistoricoResumo[], propostas: [] as PropostaResumo[], versoes: [], erro: true };
  }
}

const BTN_LINK =
  "inline-flex h-9 items-center justify-center rounded-lg border bg-background px-3.5 text-sm font-medium transition-colors hover:bg-muted";

export default async function HistoricoPage({ params, searchParams }: PageProps<"/studio/quizzes/[id]/historico">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const sp = await searchParams;
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  const filtro = lerFiltroHistorico(typeof sp.filtro === "string" ? sp.filtro : undefined);
  const { entradas, propostas, versoes, erro } = await carregar(id);
  const agora = new Date();

  const todos = montarLinhaDoTempo(
    entradas,
    propostas,
    versoes.map((v) => ({ id: v.id, versionNumber: v.versionNumber, createdAt: v.createdAt, createdBy: v.createdBy })),
  );
  const eventos = filtrarEventos(todos, filtro);
  const pessoas = pessoasDoHistorico(todos);

  // "Ver diff": a entrada escolhida com o antes e depois dela.
  let aberta: HistoricoEntrada | null = null;
  const escolhida = typeof sp.entrada === "string" ? sp.entrada : undefined;
  if (escolhida && entradas.some((e) => e.id === escolhida)) {
    const entrada = await propostaService().buscarEntrada(escolhida).catch(() => null);
    aberta = entrada && entrada.quizId === id ? entrada : null;
  }

  const q = (f: FiltroHistorico, entrada?: string) => {
    const params = new URLSearchParams();
    if (f.tipo !== "tudo") params.set("filtro", filtroParaQuery(f));
    if (entrada) params.set("entrada", entrada);
    const s = params.toString();
    return `/quizzes/${id}/historico${s ? `?${s}` : ""}`;
  };
  const chips: { rotulo: string; filtro: FiltroHistorico }[] = [
    { rotulo: "Tudo", filtro: { tipo: "tudo" } },
    ...pessoas.map((p) => ({ rotulo: p.nome, filtro: { tipo: "pessoa", email: p.email } as FiltroHistorico })),
    { rotulo: "Via MCP", filtro: { tipo: "mcp" } },
    { rotulo: "Publicações", filtro: { tipo: "publicacoes" } },
  ];
  const ativo = filtroParaQuery(filtro);

  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-4 py-6 sm:py-8">
      <div className="grid gap-1">
        <h2 className="font-heading text-2xl font-bold leading-8">Histórico</h2>
        <p className="text-sm text-muted-foreground">
          Toda mudança, de quem e por onde: editor, MCP ou importação. Desfazer cria uma revisão nova que volta ao estado anterior.
        </p>
      </div>

      {erro ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Não foi possível carregar o histórico agora. Recarregue a página; se continuar, avise o time.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Filtrar" className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <Link
                key={c.rotulo + filtroParaQuery(c.filtro)}
                href={q(c.filtro)}
                aria-current={filtroParaQuery(c.filtro) === ativo ? "true" : undefined}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                  filtroParaQuery(c.filtro) === ativo ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {c.rotulo}
              </Link>
            ))}
          </div>

          {aberta && <DiffDaEntrada entrada={aberta} fechar={q(filtro)} agora={agora} />}

          {eventos.length === 0 ? (
            <section className="grid justify-items-center gap-2 rounded-2xl border bg-card p-8 text-center">
              <h3 className="font-heading text-lg font-bold">{todos.length === 0 ? "Nada no histórico ainda" : "Nada neste filtro"}</h3>
              <p className="max-w-md text-sm text-muted-foreground">
                {todos.length === 0
                  ? "As próximas edições, propostas do MCP e publicações deste quiz aparecem aqui."
                  : "Nenhum evento combina com esse filtro. Volte para Tudo para ver o resto."}
              </p>
              {todos.length > 0 && (
                <Link href={q({ tipo: "tudo" })} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                  Ver tudo
                </Link>
              )}
            </section>
          ) : (
            <section className="rounded-2xl border bg-card px-4 py-1 sm:px-5">
              <ol className="m-0 list-none p-0">
                {eventos.map((e) => (
                  <Linha key={e.id} evento={e} quizId={id} agora={agora} entradas={entradas} verDiff={e.tipo === "historico" ? q(filtro, e.entrada.id) : undefined} />
                ))}
              </ol>
            </section>
          )}
          {entradas.length >= LIMITE && <p className="text-xs text-muted-foreground">Mostrando as {LIMITE} entradas mais recentes do editor e do MCP.</p>}
        </>
      )}
    </div>
  );
}

function Linha({ evento, quizId, agora, entradas, verDiff }: { evento: EventoTempo; quizId: string; agora: Date; entradas: HistoricoResumo[]; verDiff?: string }) {
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 border-t py-3.5 first:border-t-0">
      <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">{quandoLabel(evento.quando, agora)}</span>
      <span className="grid min-w-0 grow basis-60 gap-0.5">
        <strong className="break-words font-semibold">{evento.titulo}</strong>
        <span className="text-xs text-muted-foreground">{evento.detalhe}</span>
      </span>
      <span className="flex items-start gap-2">
        {evento.tipo === "historico" && verDiff && (
          <>
            <Link href={`${verDiff}#diff`} className={BTN_LINK}>
              Ver diff
            </Link>
            {podeDesfazer(evento.entrada, entradas) && <DesfazerBotao entradaId={evento.entrada.id} resumo={evento.titulo} />}
          </>
        )}
        {evento.tipo === "proposta" && (
          <Link href={`/quizzes/${quizId}/propostas?proposta=${evento.propostaId}`} className={BTN_LINK}>
            Ver
          </Link>
        )}
        {evento.tipo === "publicacao" && (
          <Link href={`/quizzes/${quizId}/versions/${evento.versaoId}`} className={BTN_LINK}>
            Ver
          </Link>
        )}
      </span>
    </li>
  );
}

function DiffDaEntrada({ entrada, fechar, agora }: { entrada: HistoricoEntrada; fechar: string; agora: Date }) {
  const itens = diffItens(entrada.documentoAntes, entrada.documentoDepois);
  const nomes = nomesDasEtapas(entrada.documentoAntes, entrada.documentoDepois);
  return (
    <section id="diff" aria-label="Diff da entrada" className="grid scroll-mt-20 gap-3 rounded-2xl border border-l-4 border-l-primary bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid grow gap-0.5">
          <h3 className="font-heading text-lg font-bold">
            Revisão {entrada.revisaoAntes} para {entrada.revisaoDepois}
          </h3>
          <p className="text-xs text-muted-foreground">{quandoLabel(entrada.criadoEm, agora)}{entrada.resumo ? ` · ${entrada.resumo}` : ""}</p>
        </div>
        <Link href={fechar} className={BTN_LINK}>
          Fechar
        </Link>
      </div>
      {itens.length === 0 ? (
        <p className="text-sm text-muted-foreground">Essa entrada não mudou nada que o diff mostra (por exemplo, só rastreamento).</p>
      ) : (
        <ul className="grid gap-3">
          {itens.map((item) => (
            <li key={item.id} className="grid gap-2 rounded-xl border p-3">
              <h4 className="font-heading text-sm font-bold">{item.rotulo}</h4>
              <ItemDiff item={item} nomes={nomes} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
