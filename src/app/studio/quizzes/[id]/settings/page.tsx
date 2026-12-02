import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { DomainsCard } from "@/features/domains/components/domains-card";
import { domainService } from "@/features/domains/server";
import { archiveQuizAction, duplicateQuizAction, updateQuizMetaAction } from "@/features/quiz/actions";
import { QuizMetaForm } from "@/features/quiz/components/quiz-meta-form";
import { quizService } from "@/features/quiz/server";
import { SaveTemplateForm } from "@/features/templates/components/save-template-form";

// Lê params e dados privados por request.
export const instant = false;

const SECTIONS = [
  { id: "dados", label: "Dados do quiz" },
  { id: "dominios", label: "Domínios" },
  { id: "duplicar", label: "Duplicar ou traduzir" },
  { id: "template", label: "Salvar como template" },
  { id: "arquivar", label: "Zona de perigo" },
] as const;

// Seção de configurações: um card com título e explicação em cima e o formulário embaixo.
function Section({ id, title, description, children, tone }: { id: string; title: string; description: ReactNode; children: ReactNode; tone?: "danger" }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className={`grid scroll-mt-24 gap-4 rounded-2xl border bg-card p-5 ${tone === "danger" ? "border-destructive/40" : ""}`}>
      <div className="grid gap-1">
        <h3 id={`${id}-titulo`} className={`font-heading font-bold ${tone === "danger" ? "text-destructive" : ""}`}>{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default async function QuizSettingsPage({ params }: PageProps<"/studio/quizzes/[id]/settings">) {
  await requireStudioUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const quiz = await quizService().findById(id);
  if (!quiz || quiz.status === "archived") notFound();
  const domains = await domainService().listForQuiz(id);

  const meta = { name: quiz.name, slug: quiz.slug, locale: quiz.locale, currency: quiz.currency };

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-6 px-4 py-8 md:grid-cols-[12rem_1fr]">
      <h2 className="sr-only">Configurações</h2>
      <nav aria-label="Seções das configurações" className="hidden gap-1 md:sticky md:top-4 md:grid">
        {SECTIONS.map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className={`rounded-lg px-2.5 py-2 text-sm font-medium hover:bg-muted hover:text-foreground ${sec.id === "arquivar" ? "text-destructive" : "text-muted-foreground"}`}
          >
            {sec.label}
          </a>
        ))}
      </nav>

      <div className="grid gap-4">
        <Section id="dados" title="Dados do quiz" description="Nome interno, endereço (/slug), idioma e moeda das ofertas.">
          <QuizMetaForm action={updateQuizMetaAction.bind(null, quiz.id)} defaults={meta} submitLabel="Salvar" successMessage="Salvo." />
        </Section>

        <Section
          id="dominios"
          title="Domínios"
          description={<>Cadastrados na Vercel automaticamente. O quiz abre em /{quiz.slug} ou na raiz, se o domínio for o padrão.</>}
        >
          <DomainsCard quizId={quiz.id} slug={quiz.slug} domains={domains} />
        </Section>

        <Section id="duplicar" title="Duplicar ou traduzir" description="Cria um rascunho novo com a mesma estrutura, por exemplo para outro idioma.">
          <QuizMetaForm
            action={duplicateQuizAction.bind(null, quiz.id)}
            defaults={{ ...meta, name: `${quiz.name} (cópia)`, slug: `${quiz.slug}-copia` }}
            submitLabel="Duplicar"
          />
        </Section>

        <Section id="template" title="Salvar como template" description="Guarda o rascunho atual (etapas, tema e ofertas) para começar outros quizzes a partir dele.">
          <SaveTemplateForm quizId={quiz.id} defaultName={quiz.name} />
        </Section>

        <Section id="arquivar" title="Zona de perigo" tone="danger" description="Arquivar tira o quiz da lista do Studio. Não dá para desfazer por aqui.">
          <form action={archiveQuizAction.bind(null, quiz.id)} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Arquivar “{quiz.name}”</p>
            <Button type="submit" variant="destructive">Arquivar quiz</Button>
          </form>
        </Section>
      </div>
    </div>
  );
}
