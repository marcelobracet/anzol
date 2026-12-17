import { funcaoNaoExiste, type Capacidades } from "../fila/capacidades.ts";
import { MOTIVO_SESSAO_EXPIRADA } from "./repositorio.ts";
import type { ArquivoGravado, ConteudoLido, OfertaPega, Progresso, RepositorioOfertas, TravadasDevolvidas } from "./repositorio.ts";

type Fetch = typeof fetch;

interface LinhaOferta { id: string; fonte: string; fonte_id: string; url: string; tentativas: number }

/**
 * Repositório de ofertas sobre a REST/RPC do Supabase com a service key (mesmo estilo de
 * `fila/supabase.ts`). A atomicidade de `pegarProxima` está em `pegar_proxima_oferta` (migração 0019).
 */
export class RepositorioOfertasSupabase implements RepositorioOfertas {
  private base: string;
  constructor(url: string, private chave: string, private http: Fetch = fetch, private cap?: Capacidades) {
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

  private agora = () => new Date().toISOString();
  private coletando = (id: string) => `ofertas?id=eq.${id}&status=eq.coletando`;

  /** Igual a `fila/supabase.ts`: 4 argumentos (0020, exige também a sessão do Swipe Offers) ou, sem a migração, 1. */
  private async rpcPegar(worker: string): Promise<LinhaOferta[] | LinhaOferta | null> {
    if (this.cap) {
      try {
        return (await this.chamar("rpc/pegar_proxima_oferta", {
          method: "POST",
          corpo: { p_worker: worker, p_versao: this.cap.versao, p_armazenamento: this.cap.armazenamento, p_sessao: this.cap.sessaoSwipe },
        })) as LinhaOferta[] | LinhaOferta | null;
      } catch (e) {
        if (!funcaoNaoExiste(e)) throw e;
      }
    }
    return (await this.chamar("rpc/pegar_proxima_oferta", { method: "POST", corpo: { p_worker: worker } })) as LinhaOferta[] | LinhaOferta | null;
  }

  async pegarProxima(worker: string): Promise<OfertaPega | null> {
    const linhas = await this.rpcPegar(worker);
    const l = Array.isArray(linhas) ? linhas[0] : linhas;
    if (!l || !l.id) return null;
    return { id: l.id, fonte: l.fonte, fonteId: l.fonte_id, url: l.url, tentativas: l.tentativas };
  }

  async batimento(id: string): Promise<void> {
    const t = this.agora();
    await this.chamar(this.coletando(id), { method: "PATCH", prefer: "return=minimal", corpo: { batimento_em: t, atualizado_em: t } });
  }

  async estaCancelada(id: string): Promise<boolean> {
    const linhas = (await this.chamar(`ofertas?id=eq.${id}&select=status`, { method: "GET" })) as { status: string }[];
    return linhas[0]?.status === "cancelada";
  }

  async salvarConteudo(id: string, c: ConteudoLido): Promise<void> {
    await this.chamar(this.coletando(id), {
      method: "PATCH", prefer: "return=minimal",
      corpo: { ...(c.titulo ? { titulo: c.titulo } : {}), links: c.links, publico: c.publico, atualizado_em: this.agora() },
    });
  }

  async progresso(id: string, p: Progresso): Promise<void> {
    await this.chamar(this.coletando(id), { method: "PATCH", prefer: "return=minimal", corpo: { progresso: p, atualizado_em: this.agora() } });
  }

  async registrarArquivo(id: string, a: ArquivoGravado): Promise<void> {
    await this.chamar("ofertas_arquivos?on_conflict=oferta_id,pasta,nome", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      corpo: {
        oferta_id: id, pasta: a.pasta, nome: a.nome, tipo: a.tipo, bytes: a.bytes, url_origem: a.urlOrigem,
        chave_armazenamento: a.chaveArmazenamento, preview: a.preview, status: a.status, erro: a.erro,
      },
    });
  }

  async enfileirarCaptura(_id: string, funilUrl: string): Promise<string> {
    const linhas = (await this.chamar("capturas", { method: "POST", prefer: "return=representation", corpo: { url: funilUrl } })) as { id: string }[];
    if (!linhas[0]?.id) throw new Error("Supabase capturas: sem id na resposta");
    return linhas[0].id;
  }

  async concluir(id: string, r: { capturaId: string | null; totalBytes: number; avisos: string[] }): Promise<void> {
    await this.chamar(this.coletando(id), {
      method: "PATCH", prefer: "return=minimal",
      corpo: { status: "pronta", motivo: null, captura_id: r.capturaId, total_bytes: r.totalBytes, avisos: r.avisos, atualizado_em: this.agora() },
    });
  }

  async parar(id: string, motivo: string): Promise<void> {
    await this.chamar(this.coletando(id), { method: "PATCH", prefer: "return=minimal", corpo: { status: "parou", motivo, atualizado_em: this.agora() } });
  }

  async falhar(id: string, motivo: string): Promise<void> {
    await this.chamar(this.coletando(id), {
      method: "PATCH", prefer: "return=minimal", corpo: { status: "falhou", motivo: motivo.slice(0, 1000), atualizado_em: this.agora() },
    });
  }

  async retomarParadasPorSessao(): Promise<number> {
    const linhas = (await this.chamar(`ofertas?status=eq.parou&motivo=eq.${MOTIVO_SESSAO_EXPIRADA}&select=id`, {
      method: "PATCH", prefer: "return=representation", corpo: { status: "na_fila", motivo: null, worker: null, atualizado_em: this.agora() },
    })) as { id: string }[] | null;
    return linhas?.length ?? 0;
  }

  async devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas> {
    const linhas = (await this.chamar("rpc/devolver_ofertas_travadas", {
      method: "POST", corpo: { p_limite: `${Math.round(limiteMs / 1000)} seconds`, p_max: maxTentativas },
    })) as { devolvidas: number; falhadas: number }[];
    return { devolvidas: linhas[0]?.devolvidas ?? 0, falhadas: linhas[0]?.falhadas ?? 0 };
  }
}
