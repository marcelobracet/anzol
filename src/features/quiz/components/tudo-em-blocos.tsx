"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { aplicarConversaoAction, verConversaoAction } from "../converter-actions";
import type { LinhaConversao } from "../converter-rascunhos";

const SITUACAO: Record<LinhaConversao["situacao"], string> = {
  ja_em_blocos: "Já em blocos",
  seria_convertido: "Vai converter",
  convertido: "Convertido",
  conflito: "Alguém estava editando: rode de novo",
  erro: "Erro",
};

// Converte o rascunho de todos os quizzes de uma vez: primeiro mostra o que muda, depois grava.
export function TudoEmBlocos() {
  const [linhas, setLinhas] = useState<LinhaConversao[] | null>(null);
  const [aplicado, setAplicado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pendentes = linhas?.filter((l) => l.situacao === "seria_convertido") ?? [];

  const run = (aplicar: boolean) =>
    start(async () => {
      setErro(null);
      try {
        setLinhas(await (aplicar ? aplicarConversaoAction() : verConversaoAction()));
        setAplicado(aplicar);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      }
    });

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Converte em blocos o rascunho de todos os quizzes, com o mesmo id de cada etapa: o Funil e as Respostas continuam contando junto. O que está no ar só
        muda quando alguém publicar de novo, e cada quiz convertido entra no histórico do rascunho, de onde dá para desfazer.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(false)}>
          {pending && !linhas ? "Verificando…" : "Ver o que muda"}
        </Button>
        {linhas && !aplicado && pendentes.length > 0 && (
          <Button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Converter em blocos o rascunho de ${pendentes.length} quiz(zes)?`)) run(true);
            }}
          >
            {pending ? "Convertendo…" : `Converter ${pendentes.length} quiz(zes)`}
          </Button>
        )}
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {linhas && (
        <ul className="grid gap-1 text-sm">
          {linhas.length === 0 && <li className="text-muted-foreground">Nenhum quiz.</li>}
          {linhas.map((l) => (
            <li key={l.quizId} className="flex flex-wrap justify-between gap-2 rounded-md border px-3 py-2">
              <span className="min-w-0 truncate font-medium">{l.nome}</span>
              <span className="text-muted-foreground">
                {SITUACAO[l.situacao]}
                {l.etapas > 0 && ` · ${l.etapas} etapa(s)`}
                {l.detalhe && ` · ${l.detalhe}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {linhas && !aplicado && pendentes.length === 0 && linhas.length > 0 && <p className="text-sm">Todos os rascunhos já estão em blocos.</p>}
    </div>
  );
}
