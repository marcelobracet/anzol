import type { Pedido, RepositorioCapturas, ResultadoCaptura, TelaGravada, TravadasDevolvidas } from "./repositorio.ts";

type Fetch = typeof fetch;

interface LinhaPedido {
  id: string; url: string; idioma: string | null; nome_interno: string | null;
  limites: Pedido["limites"] | null; tentativas: number;
}

/**
 * Repositório sobre a REST/RPC do Supabase (PostgREST) com a service key, via `fetch`:
 * não precisa de `@supabase/supabase-js` para meia dúzia de chamadas. A atomicidade do
 * `pegarProximo` está na função SQL `pegar_proxima_captura` (migração `0016_capturas.sql`).
 */
export class RepositorioSupabase implements RepositorioCapturas {
  private base: string;
  constructor(url: string, private chave: string, private http: Fetch = fetch) {
    this.base = `${url.replace(/\/+$/, "")}/rest/v1`;
  }

  private async chamar(caminho: string, init: { method: string; corpo?: unknown; prefer?: string }): Promise<unknown> {
    const r = await this.http(`${this.base}/${caminho}`, {
      method: init.method,
      headers: {
        apikey: this.chave, authorization: `Bearer ${this.chave}`, "content-type": "application/json",
        ...(init.prefer ? { prefer: init.prefer } : {}),
      },
      body: init.corpo === undefined ? undefined : JSON.stringify(init.corpo),
    });
    if (!r.ok) throw new Error(`Supabase ${init.method} ${caminho.split("?")[0]}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    const texto = await r.text();
    return texto ? JSON.parse(texto) : null;
  }

  async pegarProximo(worker: string): Promise<Pedido | null> {
    const linhas = (await this.chamar("rpc/pegar_proxima_captura", { method: "POST", corpo: { p_worker: worker } })) as LinhaPedido[] | LinhaPedido | null;
    const l = Array.isArray(linhas) ? linhas[0] : linhas;
    if (!l || !l.id) return null;
    return { id: l.id, url: l.url, idioma: l.idioma, nomeInterno: l.nome_interno, limites: l.limites ?? {}, tentativas: l.tentativas };
  }

  async registrarTela(id: string, indice: number, tela: TelaGravada): Promise<void> {
    await this.chamar("capturas_telas?on_conflict=captura_id,ordem", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      corpo: { captura_id: id, ordem: indice, dados: tela.dados, print_url: tela.printUrl },
    });
  }

  async batimento(id: string): Promise<void> {
    const agora = new Date().toISOString();
    await this.chamar(`capturas?id=eq.${id}&status=eq.capturando`, { method: "PATCH", prefer: "return=minimal", corpo: { batimento_em: agora, atualizado_em: agora } });
  }

  async concluir(id: string, r: ResultadoCaptura): Promise<void> {
    await this.chamar(`capturas?id=eq.${id}&status=eq.capturando`, {
      method: "PATCH", prefer: "return=minimal",
      corpo: { status: r.status, avisos: r.avisos, contagens: r.contagens, resultado: r.captura ?? null, atualizado_em: new Date().toISOString() },
    });
  }

  async falhar(id: string, erro: string): Promise<void> {
    await this.chamar(`capturas?id=eq.${id}&status=eq.capturando`, {
      method: "PATCH", prefer: "return=minimal", corpo: { status: "falhou", erro: erro.slice(0, 1000), atualizado_em: new Date().toISOString() },
    });
  }

  async estaCancelada(id: string): Promise<boolean> {
    const linhas = (await this.chamar(`capturas?id=eq.${id}&select=status`, { method: "GET" })) as { status: string }[];
    return linhas[0]?.status === "cancelada";
  }

  async devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas> {
    const linhas = (await this.chamar("rpc/devolver_capturas_travadas", {
      method: "POST", corpo: { p_limite: `${Math.round(limiteMs / 1000)} seconds`, p_max: maxTentativas },
    })) as { devolvidas: number; falhadas: number }[];
    return { devolvidas: linhas[0]?.devolvidas ?? 0, falhadas: linhas[0]?.falhadas ?? 0 };
  }
}
