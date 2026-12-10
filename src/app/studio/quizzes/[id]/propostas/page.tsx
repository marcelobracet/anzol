import { Info } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import {
  contarPendentes,
  contarPorFiltro,
  descricaoDaAcao,
  filtrarItens,
  filtroTipoValido,
  FILTROS_TIPO,
  haQuanto,
  nomesDasEtapas,
  quemFez,
  ROTULO_FILTRO_TIPO,
  ROTULO_STATUS_ITEM,
  ROTULO_STATUS_PROPOSTA,
  type FiltroTipo,
} from "@/features/propostas/apresentacao";
import { ItemBotoes, TopoBotoes } from "@/features/propostas/components/decisao-botoes";
import { ItemDiff, Marcacoes } from "@/features/propostas/components/item-diff";
import { propostaService } from "@/features/propostas/server";
import type { Proposta, PropostaItem, PropostaResumo } from "@/features/propostas/types";
import { quizService } from "@/features/quiz/server";

export const instant = false;

const RECENTES = 8;

const PILL = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";
const PILL_STATUS: Record<string, string> = {
  aceito: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  recusado: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  obsoleto: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

// Nome interno da etapa (onde ficam as marcações do playbook); vazio para o resto.
function nomeInterno(item: PropostaItem): string {
  if (item.tipo !== "etapa") return "";
  const name = ((item.depois ?? item.antes) as { name?: unknown } | null)?.name;
  return typeof name === "string" ? name : "";
}

async function carregar(quizId: string, escolhida: string | undefined) {
  try {
    const lista = await propostaService().listar(quizId);
    const abertas = lista.filter((p) => p.status === "aberta");
    const id = lista.some((p) => p.id === escolhida) ? escolhida : (abertas[0] ?? lista[0])?.id;
    const proposta = id ? await propostaService().buscar(id) : null;
    return { lista, abertas, proposta: proposta?.quizId === quizId ? proposta : null, erro: false };
  } catch (error) {
    console.error("[propostas] não consegui carregar", String(error));
    return { lista: [] as PropostaResumo[], abertas: [] as PropostaResumo[], proposta: null as Proposta | null, erro: true };
  }
}

export default async function PropostasPage({ params, searchParams }: PageProps<"/studio/quizzes/[id]/propostas">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const sp = await searchParams;
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();

  const escolhida = typeof sp.proposta === "string" ? sp.proposta : undefined;
  const filtro = filtroTipoValido(typeof sp.tipo === "string" ? sp.tipo : undefined);
  const { lista, abertas, proposta, erro } = await carregar(id, escolhida);
  const agora = new Date();
  const href = (propostaId: string, tipo: FiltroTipo = "todos") => `/quizzes/${id}/propostas?proposta=${propostaId}${tipo === "todos" ? "" : `&tipo=${tipo}`}`;

  if (erro) {
    return (
      <div className="mx-auto grid max-w-5xl gap-4 px-4 py-8">
        <h2 className="font-heading text-2xl font-bold">O que mudou</h2>
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Não foi possível carregar as propostas agora. Recarregue a página; se continuar, avise o time.
        </p>
      </div>
    );
  }

  if (lista.length === 0 || !proposta) {
    return (
      <div className="mx-auto grid max-w-5xl gap-4 px-4 py-8">
        <h2 className="font-heading text-2xl font-bold">O que mudou</h2>
        <section className="grid justify-items-center gap-2 rounded-2xl border bg-card p-8 text-center">
          <h3 className="font-heading text-lg font-bold">Nenhuma proposta por aqui</h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Quando o Claude, pelo MCP, propuser mudanças neste quiz, elas aparecem aqui para você aceitar ou recusar item por item. O rascunho só muda quando você aceita.
          </p>
          <Link href={`/quizzes/${id}/historico`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            Ver o histórico do quiz
          </Link>
        </section>
      </div>
    );
  }

  const contagem = contarPorFiltro(proposta.itens);
  const itens = filtrarItens(proposta.itens, filtro);
  const pendentes = contarPendentes(proposta.itens);
  const aberta = proposta.status === "aberta";
  const conflitos = aberta ? propostaService().conflitos(proposta, quiz.draftDocument) : new Map<string, string>();
  const nomes = nomesDasEtapas(proposta.documentoBase, proposta.documentoProposto);
  const recentes = lista.filter((p) => p.status !== "aberta").slice(0, RECENTES);

  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-4 py-6 sm:py-8">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid min-w-0 grow gap-1">
          <h2 className="font-heading text-2xl font-bold leading-8">O que mudou</h2>
          <p className="text-sm text-muted-foreground">
            Proposta de {quemFez(proposta.autor, proposta.origem)}
            {proposta.origem === "mcp" ? " via MCP" : ""} · {haQuanto(proposta.criadoEm, agora)} · baseada na revisão {proposta.revisaoBase}
          </p>
          {proposta.resumo && <p className="text-sm font-medium">{proposta.resumo}</p>}
        </div>
        {aberta && <TopoBotoes propostaId={proposta.id} pendentes={pendentes} total={proposta.itens.length} />}
      </div>

      {aberta ? (
        <div className="flex gap-2.5 rounded-xl border bg-muted px-3.5 py-3 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Aceitar cria uma nova revisão do rascunho. Nada vai ao ar até você publicar, e tudo pode ser desfeito no{" "}
            <Link href={`/quizzes/${id}/historico`} className="font-medium text-primary underline-offset-2 hover:underline">
              histórico
            </Link>
            .
            {quiz.draftRevision !== proposta.revisaoBase &&
              ` O rascunho já está na revisão ${quiz.draftRevision}: o que mudou no Studio desde a proposta fica como obsoleto ao aceitar.`}
          </span>
        </div>
      ) : (
        <p className="rounded-xl border bg-muted px-3.5 py-3 text-sm">
          Proposta {ROTULO_STATUS_PROPOSTA[proposta.status].toLowerCase()}
          {proposta.decididoPor ? ` por ${quemFez(proposta.decididoPor, "editor")}` : ""}
          {proposta.decididoEm ? ` ${haQuanto(proposta.decididoEm, agora)}` : ""}.
        </p>
      )}

      {(abertas.length > 1 || recentes.length > 0) && (
        <nav aria-label="Propostas do quiz" className="grid gap-2">
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {[...abertas, ...recentes].map((p) => (
              <li key={p.id} className="shrink-0">
                <Link
                  href={href(p.id)}
                  aria-current={p.id === proposta.id ? "true" : undefined}
                  className={`grid min-w-44 max-w-64 gap-0.5 rounded-xl border px-3 py-2 text-sm transition-colors ${
                    p.id === proposta.id ? "border-primary bg-primary/5" : "bg-card hover:bg-muted"
                  }`}
                >
                  <span className="truncate font-medium">{p.resumo || `${p.itens.length} mudanças`}</span>
                  <span className="text-xs text-muted-foreground">
                    {quemFez(p.autor, p.origem)} · {haQuanto(p.criadoEm, agora)} · {ROTULO_STATUS_PROPOSTA[p.status]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div role="group" aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
        {FILTROS_TIPO.filter((f) => f === "todos" || contagem[f] > 0 || f === filtro).map((f) => (
          <Link
            key={f}
            href={href(proposta.id, f)}
            aria-current={f === filtro ? "true" : undefined}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              f === filtro ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {ROTULO_FILTRO_TIPO[f]} ({contagem[f]})
          </Link>
        ))}
      </div>

      {itens.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum item deste tipo nesta proposta.</p>
      ) : (
        <ul className="grid gap-3">
          {itens.map((item) => {
            const conflito = conflitos.get(item.id);
            return (
              <li key={item.id}>
                <article className="grid gap-3 rounded-2xl border bg-card p-4" aria-label={item.rotulo}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h3 className="flex min-w-0 flex-wrap items-center gap-2 font-heading text-base font-bold">
                      <span className="break-words">{item.rotulo}</span>
                      <Marcacoes texto={nomeInterno(item)} />
                    </h3>
                    <span className="text-xs text-muted-foreground">{descricaoDaAcao(item)}</span>
                    <span className="grow" />
                    {item.status === "pendente" ? (
                      aberta && <ItemBotoes propostaId={proposta.id} itemId={item.id} rotulo={item.rotulo} />
                    ) : (
                      <span className={`${PILL} ${PILL_STATUS[item.status]}`}>{ROTULO_STATUS_ITEM[item.status]}</span>
                    )}
                  </div>
                  <ItemDiff item={item} nomes={nomes} />
                  {item.status === "obsoleto" && (
                    <p className="text-xs text-muted-foreground">
                      {item.motivo ?? "Mudou no Studio depois da proposta."} Peça ao Claude para refazer a proposta sobre o rascunho atual.
                    </p>
                  )}
                  {conflito && (
                    <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      {conflito}. Se aceitar, este item vira obsoleto e não é aplicado.
                    </p>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}
      {filtro !== "todos" && aberta && (
        <p className="text-xs text-muted-foreground">Os botões do topo valem para todos os itens pendentes da proposta, não só os filtrados.</p>
      )}
    </div>
  );
}
