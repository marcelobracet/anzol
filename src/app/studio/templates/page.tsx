import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { deleteTemplateAction } from "@/features/templates/actions";
import { templateService } from "@/features/templates/server";

// Lista privada e sempre fresca.
export const instant = false;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function TemplatesPage({ searchParams }: PageProps<"/studio/templates">) {
  await requireStudioUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const templates = await templateService().list();
  const match = (name: string) => !q || name.toLowerCase().includes(q.toLowerCase());
  const own = templates.filter((t) => !t.builtIn && match(t.name));
  const builtIn = templates.filter((t) => t.builtIn && match(t.name));
  const useHref = (id: string) => `/?${new URLSearchParams({ novo: "1", template: id })}#novo-quiz`;

  const card = (t: (typeof templates)[number]) => (
    <li key={t.id} className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
      <span className="flex items-start justify-between gap-3">
        <span className="font-heading leading-snug font-bold">{t.name}</span>
        {t.builtIn && <Badge variant="secondary" className="shrink-0">Padrão</Badge>}
      </span>
      <span className="text-xs text-muted-foreground">
        {t.builtIn ? "Incluído no Anzol" : `Salvo em ${dateFormat.format(new Date(t.createdAt))} · ${t.createdBy}`}
      </span>
      <span className="mt-auto flex flex-wrap items-center gap-2">
        <Link href={useHref(t.id)} className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          Usar template
        </Link>
        {!t.builtIn && (
          <form action={deleteTemplateAction.bind(null, t.id)} className="ml-auto">
            <Button type="submit" variant="ghost" size="sm">Excluir</Button>
          </form>
        )}
      </span>
    </li>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end gap-4">
        <div className="grow">
          <h1 className="font-heading text-2xl font-bold">Templates</h1>
          <p className="text-sm text-muted-foreground">Comece de um quiz que já funciona e troque o conteúdo.</p>
        </div>
        <form action="/templates" className="grid gap-1 text-xs text-muted-foreground">
          <label htmlFor="busca-template">Buscar template</label>
          <input
            id="busca-template"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Nome do template"
            className="h-9 w-60 rounded-lg border bg-card px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
        </form>
      </div>

      <section className="grid gap-3">
        <h2 className="font-heading font-bold">Do time</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {own.map(card)}
          <li>
            <Link
              href="/?novo=1#novo-quiz"
              className="flex h-full min-h-36 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed p-5 text-muted-foreground hover:border-primary/50 hover:text-foreground"
            >
              <span className="font-semibold text-foreground">Quiz em branco</span>
              <span className="text-xs">Monte do zero no editor</span>
            </Link>
          </li>
        </ul>
        {own.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {q ? "Nenhum template do time com esse nome." : "Nenhum template salvo ainda. Em um quiz, abra Configurações → Salvar como template."}
          </p>
        )}
      </section>

      {builtIn.length > 0 && (
        <section className="grid gap-3">
          <h2 className="font-heading font-bold">Incluídos no Anzol</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{builtIn.map(card)}</ul>
        </section>
      )}
    </div>
  );
}
