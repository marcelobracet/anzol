import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A migração 0020 é SQL; aqui só travamos as regras que o PRD 0003 exige, para ninguém afrouxá-las sem ver.
const sql = readFileSync(join(process.cwd(), "supabase/migrations/0020_captura_requisitos.sql"), "utf8");
const funcao = (assinatura: string) => {
  const i = sql.indexOf(`function public.${assinatura}`);
  expect(i, assinatura).toBeGreaterThan(-1);
  return sql.slice(i, sql.indexOf("$$;", sql.indexOf("$$", i) + 2));
};

describe("migração 0020 — captura confiável", () => {
  it("função antiga de 1 argumento nunca entrega trabalho", () => {
    for (const f of ["pegar_proxima_captura(p_worker text)", "pegar_proxima_oferta(p_worker text)"]) {
      expect(funcao(f)).not.toMatch(/update/i);
    }
  });

  it("captura exige versão mínima e R2", () => {
    const f = funcao("pegar_proxima_captura(p_worker text, p_versao integer, p_armazenamento text)");
    expect(f).toMatch(/p_versao < coalesce\(v_min/);
    expect(f).toMatch(/p_armazenamento is distinct from 'r2'/);
  });

  it("oferta exige versão, R2 e a sessão do Swipe Offers", () => {
    const f = funcao("pegar_proxima_oferta(p_worker text, p_versao integer, p_armazenamento text, p_sessao boolean)");
    expect(f).toMatch(/p_versao < coalesce\(v_min/);
    expect(f).toMatch(/p_armazenamento is distinct from 'r2'/);
    expect(f).toMatch(/p_sessao is not true/);
  });

  it("tabela de requisitos fechada e funções só para a service key", () => {
    expect(sql).toMatch(/captura_requisitos enable row level security/);
    expect(sql.match(/revoke execute on function/g)).toHaveLength(4);
  });
});
