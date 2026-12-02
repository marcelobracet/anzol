import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { deleteTemplateAction } from "@/features/templates/actions";
import { templateService } from "@/features/templates/server";

// Lista privada e sempre fresca.
export const instant = false;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function TemplatesPage() {
  await requireStudioUser();
  const templates = await templateService().list();
  const own = templates.filter((t) => !t.builtIn);
  const builtIn = templates.filter((t) => t.builtIn);

  const card = (t: (typeof templates)[number]) => (
    <li key={t.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <span className="flex items-start justify-between gap-3">
        <span className="font-heading font-bold leading-snug">{t.name}</span>
        {t.builtIn && <Badge variant="secondary" className="shrink-0">Padrão</Badge>}
      </span>
      <span className="mt-auto flex items-center justify-between gap-3 text-xs text-muted-foreground">
        {t.builtIn ? "Incluído no Anzol" : `${dateFormat.format(new Date(t.createdAt))} · ${t.createdBy}`}
        {!t.builtIn && (
          <form action={deleteTemplateAction.bind(null, t.id)}>
            <Button type="submit" variant="ghost" size="sm">Excluir</Button>
          </form>
        )}
      </span>
    </li>
  );

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold">Templates</h1>
        <p className="text-sm text-muted-foreground">
          Pontos de partida para quizzes novos. Para usar, escolha em “Novo quiz → Começar de”.
        </p>
      </div>

      <section className="grid gap-3">
        <h2 className="font-heading font-bold">Do time</h2>
        {own.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum template salvo ainda. Em um quiz, abra Configurações → Salvar como template.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{own.map(card)}</ul>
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
