import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { startExperimentAction, stopExperimentAction } from "../actions";
import type { Experiment } from "../schema";

type Version = { id: string; versionNumber: number };
const field = "h-9 rounded-lg border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// Teste A/B por versão: cada variante é uma versão publicada. Ver docs/ab-por-versao.md.
export function ExperimentPanel({
  quizId,
  versions,
  running,
  hosts,
  embedded = false,
}: {
  quizId: string;
  versions: Version[];
  running: Experiment | null;
  hosts: string[];
  /** Dentro do card do teste: sem borda própria e sem repetir o título. */
  embedded?: boolean;
}) {
  const box = embedded ? "grid gap-4" : "grid gap-4 rounded-xl border bg-card p-5";
  const number = (id: string) => versions.find((v) => v.id === id)?.versionNumber;

  if (running) {
    return (
      <section className={box}>
        {!embedded && (
          <div className="flex items-center gap-2">
            <h2 className="font-heading font-bold">Teste A/B · {running.name}</h2>
            <Badge>Rodando</Badge>
          </div>
        )}
        <ul className="grid gap-2 text-sm">
          {running.variants.map((v) => (
            <li key={v.key} className="flex flex-wrap items-center gap-3">
              <span className="w-56">{v.key} · {v.label} (versão {number(v.versionId)}) · peso {v.weight}</span>
              {hosts.map((host) => (
                <a key={host} href={`https://${host}/?ab=${v.key}`} target="_blank" rel="noreferrer" className="text-muted-foreground underline-offset-2 hover:underline">
                  {host}/?ab={v.key}
                </a>
              ))}
              <form action={stopExperimentAction.bind(null, quizId, v.versionId)}>
                <Button type="submit" size="sm" variant="outline">Encerrar com {v.key} vencedora</Button>
              </form>
            </li>
          ))}
        </ul>
        <form action={stopExperimentAction.bind(null, quizId, null)}>
          <Button type="submit" size="sm" variant="ghost">Encerrar sem vencedora</Button>
        </form>
      </section>
    );
  }

  if (versions.length < 2) return null;
  return (
    <form action={startExperimentAction.bind(null, quizId)} className={box}>
      {!embedded && <h2 className="font-heading font-bold">Teste A/B</h2>}
      <p className="text-sm text-muted-foreground">Cada visitante cai sempre na mesma variante. Use ?ab=A, ?ab=B para ver cada uma.</p>
      <input name="name" required maxLength={120} placeholder="Nome do teste" aria-label="Nome do teste" className={field} />
      {["A", "B", "C"].map((key) => (
        <div key={key} className="flex flex-wrap items-center gap-2">
          <span className="w-4 font-medium">{key}</span>
          <select name={`version${key}`} required={key !== "C"} defaultValue="" aria-label={`Versão da variante ${key}`} className={field}>
            <option value="">{key === "C" ? "(sem variante C)" : "Versão…"}</option>
            {versions.map((v) => <option key={v.id} value={v.id}>Versão {v.versionNumber}</option>)}
          </select>
          <input name={`label${key}`} maxLength={60} placeholder="Rótulo" aria-label={`Rótulo da variante ${key}`} className={field} />
          <input name={`weight${key}`} type="number" min={1} max={100} defaultValue={50} className={`${field} w-20`} aria-label={`Peso da variante ${key}`} />
        </div>
      ))}
      <Button type="submit" size="sm" className="justify-self-start">Iniciar teste</Button>
    </form>
  );
}
