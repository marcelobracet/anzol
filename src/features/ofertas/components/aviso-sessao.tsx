import { InfoIcon } from "lucide-react";

const LOGIN_URL = "https://www.swipeoffers.com.br/login";

// "Quando a sessão expira": o worker só enxerga a sessão salva em arquivo (SWIPE_SESSAO), então entrar no site
// não basta: é preciso rodar `npm run swipe:login` em tools/captura e deixar o arquivo onde o worker lê.
export function AvisoSessao({ expirou }: { expirou: boolean }) {
  return (
    <section className="grid gap-3 rounded-2xl border bg-card p-5" aria-label="Sessão do Swipe Offers">
      <h2 className="font-heading text-lg font-bold">{expirou ? "A sessão expirou" : "Quando a sessão expira"}</h2>
      <div
        className={
          expirou
            ? "flex gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
            : "flex gap-2.5 rounded-xl border bg-muted p-3 text-sm"
        }
      >
        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          O Swipe Offers pediu login de novo. A coleta parou e volta sozinha depois que alguém entrar
          {expirou ? "." : " (é a única coisa que precisa de gente)."}
        </span>
      </div>
      <a
        href={LOGIN_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-11 items-center justify-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
      >
        Entrar no Swipe Offers
      </a>
      <p className="text-xs text-muted-foreground">
        A senha fica só no Swipe Offers; o Anzol guarda apenas a sessão. Para o worker usar a sessão nova, rode{" "}
        <code className="rounded bg-muted px-1 py-0.5">npm run swipe:login</code> em <code className="rounded bg-muted px-1 py-0.5">tools/captura</code>.
      </p>
    </section>
  );
}
