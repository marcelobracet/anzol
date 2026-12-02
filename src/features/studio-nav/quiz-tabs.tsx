"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { path: "", label: "Editor" },
  { path: "/versions", label: "Versões e A/B" },
  { path: "/funnel", label: "Funil" },
  { path: "/responses", label: "Respostas" },
  { path: "/settings", label: "Configurações" },
] as const;

// Abas de um quiz. A aba ativa vem da URL (a de versões cobre também o detalhe de uma versão).
export function QuizTabs({ quizId }: { quizId: string }) {
  const pathname = usePathname();
  const base = `/quizzes/${quizId}`;
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Seções do quiz">
      {TABS.map(({ path, label }) => {
        const active = path === "" ? rest === "" : rest === path || rest.startsWith(`${path}/`);
        return (
          <Link
            key={label}
            href={`${base}${path}`}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
