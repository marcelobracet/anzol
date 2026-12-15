"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { copiarEtapasAction, criarQuizDeCapturaAction, etapasDoQuizAction, type EtapaDoQuiz } from "../actions";
import type { Marca } from "../apresentacao";
import { IDIOMAS_IMPORTACAO } from "../link";
import { BTN, BTN_PRI, INPUT, MarcaTag, PANEL } from "./bits";

export type TelaParaCopiar = { id: string; numero: number; titulo: string; tipo: string; marcas: Marca[]; fundida: boolean };
export type QuizDestino = { id: string; nome: string; locale: string };

type Modo = "novo" | "copiar";

/** Passo Destino: criar um quiz novo com tudo, ou copiar etapas escolhidas para um quiz que já existe (vira proposta). */
export function DestinoForm({
  capturaId,
  origem,
  nomeSugerido,
  idiomaInicial,
  telas,
  quizzes,
  temRamos,
}: {
  capturaId: string;
  origem: string;
  nomeSugerido: string;
  idiomaInicial: string;
  telas: TelaParaCopiar[];
  quizzes: QuizDestino[];
  temRamos: boolean;
}) {
  const router = useRouter();
  const uid = useId();
  const [modo, setModo] = useState<Modo>("novo");
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [nome, setNome] = useState(nomeSugerido);
  const [idioma, setIdioma] = useState(idiomaInicial);
  const [navegacao, setNavegacao] = useState<"ramificar" | "encaixar">(temRamos ? "ramificar" : "encaixar");

  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(telas.map((t) => t.id)));
  const [quizId, setQuizId] = useState(quizzes[0]?.id ?? "");
  const [etapas, setEtapas] = useState<EtapaDoQuiz[] | null>(null);
  const [apos, setApos] = useState<string>("");
  const [carregandoEtapas, setCarregandoEtapas] = useState(false);

  const escolhidas = useMemo(() => telas.filter((t) => marcadas.has(t.id)).length, [telas, marcadas]);

  function trocarQuiz(id: string) {
    setQuizId(id);
    setEtapas(null);
    setApos("");
    if (!id) return;
    setCarregandoEtapas(true);
    etapasDoQuizAction(id)
      .then((r) => {
        if (r.success) setEtapas(r.data);
        else setErro(r.error);
      })
      .catch(() => setErro("Não consegui ler as etapas do quiz. Tente de novo."))
      .finally(() => setCarregandoEtapas(false));
  }

  function mudarModo(m: Modo) {
    setModo(m);
    setErro(null);
    if (m === "copiar" && quizId && etapas === null && !carregandoEtapas) trocarQuiz(quizId);
  }

  function alternar(id: string) {
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    start(async () => {
      try {
        if (modo === "novo") {
          const r = await criarQuizDeCapturaAction({ capturaId, nome, idioma: idioma || undefined, modo: navegacao });
          if (!r.success) return setErro(r.error);
          router.push(`/quizzes/${r.data.quizId}`);
        } else {
          const r = await copiarEtapasAction({
            capturaId,
            quizId,
            telas: telas.filter((t) => marcadas.has(t.id)).map((t) => t.id),
            aposEtapa: apos || null,
            modo: navegacao,
            idioma: idioma || undefined,
          });
          if (!r.success) return setErro(r.error);
          router.push(`/quizzes/${quizId}/propostas?proposta=${r.data.propostaId}`);
        }
      } catch {
        setErro("Não consegui falar com o servidor. Tente de novo.");
      }
    });
  }

  const opcaoModo = (valor: Modo, titulo: string, texto: string) => (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${modo === valor ? "border-primary bg-primary/5" : "bg-card"}`}
    >
      <input type="radio" name={`${uid}-destino`} value={valor} checked={modo === valor} onChange={() => mudarModo(valor)} className="mt-1 accent-[var(--primary)]" />
      <span className="grid gap-0.5">
        <strong className="text-sm">{titulo}</strong>
        <span className="text-xs text-muted-foreground">{texto}</span>
      </span>
    </label>
  );

  const semQuizzes = modo === "copiar" && quizzes.length === 0;
  const podeEnviar = modo === "novo" ? nome.trim().length > 0 : escolhidas > 0 && !!quizId && !carregandoEtapas;

  return (
    <form onSubmit={enviar} className="grid gap-5" aria-label="Destino das etapas">
      <fieldset className="grid gap-2.5 sm:grid-cols-2">
        <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Destino</legend>
        {opcaoModo("novo", "Criar um quiz novo", "Rascunho com todas as etapas, na ordem do original.")}
        {opcaoModo("copiar", "Copiar etapas para um quiz que já existe", "Escolha quais etapas e onde entram. Vira uma proposta para você revisar.")}
      </fieldset>

      <div className={modo === "copiar" ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start" : "grid max-w-xl gap-5"}>
        {modo === "copiar" && (
          <section className={PANEL} aria-label="Etapas para copiar">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-lg font-bold">Etapas para copiar</h2>
              <span role="status" className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                {escolhidas} de {telas.length} marcadas
              </span>
              <span className="grow" />
              <button type="button" className={`${BTN} h-9`} onClick={() => setMarcadas(new Set(telas.map((t) => t.id)))}>Marcar todas</button>
              <button type="button" className={`${BTN} h-9`} onClick={() => setMarcadas(new Set())}>Limpar</button>
            </div>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {telas.map((t) => (
                <li key={t.id}>
                  <label className={`flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${marcadas.has(t.id) ? "border-primary/50 bg-primary/5" : ""}`}>
                    <input type="checkbox" checked={marcadas.has(t.id)} onChange={() => alternar(t.id)} className="accent-[var(--primary)]" />
                    <span className="w-5 text-right text-sm font-semibold tabular-nums text-muted-foreground">{t.numero}</span>
                    <span className="min-w-0 grow basis-40 truncate text-sm font-medium">{t.titulo}</span>
                    <span className="text-xs text-muted-foreground">{t.tipo}</span>
                    {t.marcas.map((m) => <MarcaTag key={m.tipo} marca={m} />)}
                  </label>
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              Imagens, animações e textos vão iguais ao original; só o idioma muda. Etapas com marcação travam a publicação até serem trocadas.
            </p>
          </section>
        )}

        <div className={PANEL}>
          {modo === "novo" ? (
            <div className="grid gap-1.5">
              <label htmlFor={`${uid}-nome`} className="text-sm font-semibold">Nome do quiz</label>
              <input id={`${uid}-nome`} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required className={INPUT} />
              <span className="text-xs text-muted-foreground">Só aparece no Studio. O endereço (slug) é gerado a partir dele.</span>
            </div>
          ) : (
            <>
              <div className="grid gap-1.5">
                <label htmlFor={`${uid}-quiz`} className="text-sm font-semibold">Quiz de destino</label>
                {quizzes.length === 0 ? (
                  <p role="status" className="text-sm text-muted-foreground">Nenhum quiz ainda. Crie um quiz novo ao lado.</p>
                ) : (
                  <select id={`${uid}-quiz`} value={quizId} onChange={(e) => trocarQuiz(e.target.value)} className={INPUT}>
                    {quizzes.map((q) => <option key={q.id} value={q.id}>{q.nome} · {q.locale}</option>)}
                  </select>
                )}
                {etapas && <span className="text-xs text-muted-foreground">Rascunho atual · {etapas.length} {etapas.length === 1 ? "etapa" : "etapas"}</span>}
              </div>
              <div className="grid gap-1.5">
                <label htmlFor={`${uid}-apos`} className="text-sm font-semibold">Entram depois da etapa</label>
                <select id={`${uid}-apos`} value={apos} onChange={(e) => setApos(e.target.value)} disabled={carregandoEtapas || semQuizzes} className={INPUT}>
                  <option value="">No fim</option>
                  {(etapas ?? []).map((s, i) => <option key={s.id} value={s.id}>{i + 1} · {s.nome}</option>)}
                </select>
                {carregandoEtapas && <span role="status" className="text-xs text-muted-foreground">Lendo as etapas do quiz…</span>}
              </div>
            </>
          )}

          <div className="grid gap-1.5">
            <label htmlFor={`${uid}-idioma`} className="text-sm font-semibold">Idioma</label>
            <select id={`${uid}-idioma`} value={idioma} onChange={(e) => setIdioma(e.target.value)} className={INPUT}>
              {modo === "copiar" && <option value="">Não traduzir (manter o texto original)</option>}
              {IDIOMAS_IMPORTACAO.map((i) => <option key={i.valor} value={i.valor}>{i.rotulo}</option>)}
            </select>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor={`${uid}-nav`} className="text-sm font-semibold">Navegação</label>
            <select id={`${uid}-nav`} value={navegacao} onChange={(e) => setNavegacao(e.target.value as "ramificar" | "encaixar")} className={INPUT}>
              <option value="encaixar">Encaixar na sequência (sem ramificação)</option>
              <option value="ramificar">Manter as ramificações do original</option>
            </select>
            <span className="text-xs text-muted-foreground">
              {navegacao === "ramificar" ? "Telas que só aparecem em parte dos caminhos ficam ocultas e marcadas." : "Todas as telas entram na ordem, sem ramos."}
            </span>
          </div>

          {erro && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{erro}</p>}

          <button type="submit" disabled={pending || !podeEnviar || semQuizzes} className={BTN_PRI}>
            {pending ? (modo === "novo" ? "Criando…" : "Gerando…") : modo === "novo" ? "Criar rascunho" : "Gerar proposta"}
          </button>
          <span className="text-xs text-muted-foreground">
            {modo === "novo"
              ? `Cria um rascunho com as telas de ${origem}. Nada é publicado.`
              : "Nada muda no quiz até você aceitar em “O que mudou”."}
          </span>
        </div>
      </div>
    </form>
  );
}
