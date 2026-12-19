"use client";

import {
  Eye,
  ListOrdered,
  Paintbrush,
  Pencil,
  PanelRightClose,
  PanelRightOpen,
  ShoppingCart,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { QuizDocument } from "@/features/quiz/document/schema";
import type { Step } from "@/features/steps/schema";
import {
  addBlocksStep,
  convertAllToBlocks,
  applyStyleToAll,
  countBlocks,
  duplicateStep,
  issuesByStep,
  moveStep,
  removeStep,
  replaceStep,
  setStepReview,
  toggleHidden,
  updateSettings,
  updateTheme,
  type AddableStepType,
} from "../document-ops";
import { OffersForm } from "../forms/offers-form";
import { StepForm } from "../forms/step-form";
import { ThemeForm } from "../forms/theme-form";
import { addOffer, offerUsage, removeOffer, updateOffer } from "../offer-ops";
import { useAutosave } from "../use-autosave";
import { Preview } from "./preview";
import { PublishButton } from "./publish-button";
import { StepList } from "./step-list";

type Props = {
  quiz: {
    id: string;
    name: string;
    locale: string;
    status: string;
    draftDocument: QuizDocument;
    draftRevision: number;
  };
  nextVersion: number;
  liveUrl: string | null;
  cloudName?: string;
  bunnyHost?: string;
};

type MobilePane = "steps" | "edit" | "preview";
const MOBILE_TABS: { value: MobilePane; label: string; Icon: typeof Eye }[] = [
  { value: "steps", label: "Etapas", Icon: ListOrdered },
  { value: "edit", label: "Editar", Icon: Pencil },
  { value: "preview", label: "Prévia", Icon: Eye },
];
const navLink =
  "flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground";
const sideButton = (active: boolean) =>
  `flex min-w-0 items-center gap-2 rounded-lg border bg-background px-3 py-2.5 text-left text-sm hover:bg-muted ${active ? "border-primary ring-1 ring-primary" : ""}`;

const STATUS_TEXT = {
  pending: "Alterações pendentes…",
  saving: "Salvando…",
  saved: "Salvo · rascunho",
  error: "Erro ao salvar",
} as const;

export function QuizEditor({
  quiz,
  nextVersion,
  liveUrl,
  cloudName,
  bunnyHost,
}: Props) {
  // Tudo em blocos: etapa de tipo antigo vira blocos ao abrir (mesmo id). O que está no ar só muda ao publicar.
  const [opened] = useState(() => convertAllToBlocks(quiz.draftDocument));
  const [doc, setDoc] = useState(opened.doc);
  const [conversion, setConversion] = useState(() =>
    opened.converted ? { before: quiz.draftDocument, count: opened.converted, notes: opened.notes } : null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    doc.steps[0]?.id ?? null,
  );
  const [panel, setPanel] = useState<"step" | "theme" | "offers">("step");
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  // Abaixo de lg só um painel aparece por vez; no desktop os três ficam lado a lado.
  const [pane, setPane] = useState<MobilePane>("steps");
  const showPane = (target: MobilePane) =>
    pane === target ? "flex" : "hidden lg:flex";
  // Entre lg e 2xl o painel de edição vira gaveta à direita; em 2xl+ fica fixo.
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);
  const autosave = useAutosave(quiz.id, quiz.draftRevision);
  // Grava a conversão uma vez, como qualquer edição (entra no histórico do rascunho).
  const conversionSaved = useRef(false);
  useEffect(() => {
    if (conversionSaved.current || !opened.converted) return;
    conversionSaved.current = true;
    if (Object.keys(issuesByStep(opened.doc)).length === 0) autosave.schedule(opened.doc);
  }, [opened, autosave]);

  const issues = useMemo(() => issuesByStep(doc), [doc]);
  const valid = Object.keys(issues).length === 0;
  const invalidIds = useMemo(() => new Set(Object.keys(issues)), [issues]);
  const selected = doc.steps.find((s) => s.id === selectedId) ?? null;

  // Rascunho só é salvo quando válido: o banco nunca guarda documento quebrado.
  const update = (next: QuizDocument) => {
    setDoc(next);
    if (Object.keys(issuesByStep(next)).length === 0) autosave.schedule(next);
  };
  const openPanel = (next: "theme" | "offers") => {
    setPanel(next);
    setPane("edit");
    setDrawerOpen(true);
  };
  const select = (id: string) => {
    setSelectedId(id);
    setPanel("step");
    setPane("edit");
    setDrawerOpen(true);
    setResetKey((k) => k + 1);
  };

  const statusText = !valid
    ? "Corrija os campos para salvar"
    : autosave.status === "error"
      ? autosave.error
      : STATUS_TEXT[autosave.status];

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b bg-background px-3 py-2 sm:px-4">
        <span
          className={`min-w-0 flex-1 truncate text-xs ${!valid || autosave.status === "error" ? "text-destructive" : "text-muted-foreground"}`}
          role="status"
        >
          {statusText}
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          aria-expanded={drawerOpen}
          aria-controls="editor-edit-panel"
          className={`${navLink} hidden lg:max-2xl:flex`}
        >
          {drawerOpen ? (
            <PanelRightClose className="size-4" />
          ) : (
            <PanelRightOpen className="size-4" />
          )}
          {drawerOpen ? "Fechar edição" : "Abrir edição"}
        </button>
        {liveUrl && (
          <a
            href={liveUrl}
            target="_blank"
            rel="noreferrer"
            className={navLink}
          >
            Ver no ar ↗
          </a>
        )}
        <PublishButton
          quizId={quiz.id}
          document={doc}
          draftValid={valid}
          flush={autosave.flush}
          revision={autosave.revision}
          nextVersion={nextVersion}
          onSelectStep={select}
          onOpenPanel={openPanel}
        />
      </div>

      {conversion && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-primary/5 px-4 py-2 text-xs">
          <span>
            {conversion.count === 1 ? "1 etapa foi convertida" : `${conversion.count} etapas foram convertidas`} em blocos. O Funil e as Respostas continuam contando
            junto, e o que está no ar só muda quando você publicar.
          </span>
          {conversion.notes.length > 0 && <span className="text-muted-foreground">{conversion.notes.join(" · ")}</span>}
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              className="rounded-md border px-2.5 py-1 font-medium hover:bg-muted"
              onClick={() => {
                update(conversion.before);
                setResetKey((k) => k + 1);
                setConversion(null);
              }}
            >
              Desfazer
            </button>
            <button type="button" className="rounded-md px-2.5 py-1 text-muted-foreground hover:bg-muted" onClick={() => setConversion(null)}>
              Fechar
            </button>
          </span>
        </div>
      )}

      <div className="relative grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[clamp(220px,18vw,280px)_minmax(0,1fr)] 2xl:grid-cols-[clamp(220px,18vw,280px)_minmax(0,1fr)_clamp(300px,24vw,400px)]">
        <aside
          className={`${showPane("steps")} min-h-0 min-w-0 flex-col gap-3 overflow-y-auto bg-muted/30 p-3 lg:border-r`}
        >
          <button
            type="button"
            onClick={() => openPanel("theme")}
            className={sideButton(panel === "theme")}
          >
            <Paintbrush className="size-4 shrink-0" />{" "}
            <span className="truncate">Tema, navegação e Pixel</span>
            {issues._doc?.some((i) => i.path[0] !== "offers") && (
              <span className="text-destructive">●</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => openPanel("offers")}
            className={sideButton(panel === "offers")}
          >
            <ShoppingCart className="size-4 shrink-0" />{" "}
            <span className="truncate">Ofertas ({doc.offers.length})</span>
            {issues._doc?.some((i) => i.path[0] === "offers") && (
              <span className="text-destructive">●</span>
            )}
          </button>
          <StepList
            steps={doc.steps}
            selectedId={panel === "step" ? selectedId : null}
            invalidIds={invalidIds}
            hasOffers={doc.offers.length > 0}
            onSelect={select}
            onMove={(from, to) => update(moveStep(doc, from, to))}
            onAdd={(type: AddableStepType) => {
              const result = addBlocksStep(doc, type, selectedId ?? undefined);
              if (!result) return openPanel("offers");
              update(result.doc);
              select(result.id);
            }}
            onDuplicate={(id) => {
              const result = duplicateStep(doc, id);
              update(result.doc);
              select(result.id);
            }}
            onRemove={(id) => {
              const next = removeStep(doc, id);
              update(next);
              if (id === selectedId) select(next.steps[0].id);
            }}
            onToggleHidden={(id) => update(toggleHidden(doc, id))}
            onReview={(id, review) => update(setStepReview(doc, id, review))}
          />
        </aside>

        <section
          className={`${showPane("preview")} min-h-0 min-w-0 justify-center overflow-y-auto bg-muted/50 p-3 sm:p-6`}
        >
          <Preview
            document={doc}
            selectedId={selectedId}
            cloudName={cloudName}
            bunnyHost={bunnyHost}
            locale={quiz.locale}
            resetKey={resetKey}
            blocks={{
              activeBlockId,
              onActiveBlock: (id) => {
                setActiveBlockId(id);
                setPanel("step");
                // Entre lg e 2xl o painel é gaveta: clicar num elemento abre o painel dele.
                if (id) setDrawerOpen(true);
              },
              onChange: (step) => update(replaceStep(doc, step)),
            }}
          />
        </section>

        <aside
          id="editor-edit-panel"
          className={`${showPane("edit")} min-h-0 min-w-0 flex-col overflow-y-auto bg-background p-4 lg:border-l lg:max-2xl:absolute lg:max-2xl:inset-y-0 lg:max-2xl:right-0 lg:max-2xl:z-30 lg:max-2xl:w-[min(400px,90vw)] lg:max-2xl:shadow-2xl lg:max-2xl:transition-transform ${drawerOpen ? "" : "lg:max-2xl:invisible lg:max-2xl:translate-x-full"}`}
        >
          {panel === "offers" ? (
            <OffersForm
              offers={doc.offers}
              issues={issues._doc}
              usedBy={(id) => offerUsage(doc, id)}
              onAdd={() => update(addOffer(doc).doc)}
              onChange={(offer) => update(updateOffer(doc, offer))}
              onRemove={(id) => update(removeOffer(doc, id))}
            />
          ) : panel === "theme" ? (
            <ThemeForm
              theme={doc.theme}
              settings={doc.settings}
              issues={issues._doc}
              cloudName={cloudName}
              onTheme={(theme) => update(updateTheme(doc, theme))}
              onSettings={(settings) => update(updateSettings(doc, settings))}
              steps={doc.steps}
              tracking={doc.tracking}
              onTracking={(tracking) => update({ ...doc, tracking })}
            />
          ) : selected ? (
            <StepForm
              step={selected}
              issues={issues[selected.id]}
              cloudName={cloudName}
              offers={doc.offers}
              quizId={quiz.id}
              steps={doc.steps}
              activeBlockId={activeBlockId}
              onActiveBlock={setActiveBlockId}
              onApplyStyleToAll={(type, style) => {
                const count = countBlocks(doc, type);
                if (count > 1 && !window.confirm(`Usar este estilo nos ${count} blocos deste tipo do quiz? Eles perdem o estilo próprio (a posição livre fica).`)) return;
                update(applyStyleToAll(doc, type, style));
              }}
              onChange={(step: Step) => update(replaceStep(doc, step))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Selecione uma etapa.
            </p>
          )}
        </aside>
      </div>

      <nav
        className="grid shrink-0 grid-cols-3 border-t bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Painéis do editor"
      >
        {MOBILE_TABS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={pane === value}
            onClick={() => setPane(value)}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs font-medium ${pane === value ? "text-foreground" : "text-muted-foreground"}`}
          >
            <Icon className="size-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
