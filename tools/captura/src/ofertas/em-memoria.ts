import { randomUUID } from "node:crypto";
import { MOTIVO_SESSAO_EXPIRADA } from "./repositorio.ts";
import type { ArquivoGravado, ConteudoLido, OfertaPega, Progresso, RepositorioOfertas, StatusOferta, TravadasDevolvidas } from "./repositorio.ts";

export interface LinhaOferta {
  id: string; fonte: string; fonteId: string; url: string; titulo: string | null;
  status: StatusOferta; motivo: string | null; conteudo: ConteudoLido | null; progresso: Progresso | null;
  worker: string | null; tentativas: number; pegoEm: number | null; batimentoEm: number | null;
  capturaId: string | null; totalBytes: number; avisos: string[]; criadoEm: number;
}

/** Repositório em memória, para testes. Tudo síncrono por dentro, então `pegarProxima` é atômico. */
export class RepositorioOfertasEmMemoria implements RepositorioOfertas {
  private linhas = new Map<string, LinhaOferta>();
  private arquivosPorOferta = new Map<string, Map<string, ArquivoGravado>>();
  /** Pedidos que o coletor mandou para a fila de capturas. */
  capturasEnfileiradas: { id: string; url: string; ofertaId: string }[] = [];

  constructor(public agora: () => number = Date.now) {}

  criar(p: { fonteId: string; url?: string }): string {
    const id = randomUUID();
    this.linhas.set(id, {
      id, fonte: "swipeoffers", fonteId: p.fonteId, url: p.url ?? `https://www.swipeoffers.com.br/swipe-files/${p.fonteId}`, titulo: null,
      status: "na_fila", motivo: null, conteudo: null, progresso: null, worker: null, tentativas: 0, pegoEm: null, batimentoEm: null,
      capturaId: null, totalBytes: 0, avisos: [], criadoEm: this.agora(),
    });
    return id;
  }

  obter(id: string): LinhaOferta {
    const l = this.linhas.get(id);
    if (!l) throw new Error(`oferta ${id} não existe`);
    return l;
  }

  arquivos(id: string): ArquivoGravado[] { return [...(this.arquivosPorOferta.get(id)?.values() ?? [])]; }

  cancelar(id: string): void {
    const l = this.obter(id);
    if (l.status === "na_fila" || l.status === "coletando") l.status = "cancelada";
  }

  async pegarProxima(worker: string): Promise<OfertaPega | null> {
    const p = [...this.linhas.values()].filter((l) => l.status === "na_fila").sort((a, b) => a.criadoEm - b.criadoEm)[0];
    if (!p) return null;
    p.status = "coletando"; p.worker = worker; p.tentativas += 1; p.motivo = null;
    p.pegoEm = p.batimentoEm = this.agora();
    return { id: p.id, fonte: p.fonte, fonteId: p.fonteId, url: p.url, tentativas: p.tentativas };
  }

  async batimento(id: string): Promise<void> {
    const l = this.obter(id);
    if (l.status === "coletando") l.batimentoEm = this.agora();
  }

  async estaCancelada(id: string): Promise<boolean> { return this.obter(id).status === "cancelada"; }

  async salvarConteudo(id: string, c: ConteudoLido): Promise<void> {
    const l = this.obter(id);
    l.conteudo = c;
    if (c.titulo) l.titulo = c.titulo;
  }

  async progresso(id: string, p: Progresso): Promise<void> { this.obter(id).progresso = p; }

  async registrarArquivo(id: string, a: ArquivoGravado): Promise<void> {
    const m = this.arquivosPorOferta.get(id) ?? new Map<string, ArquivoGravado>();
    m.set(`${a.pasta}/${a.nome}`, a);
    this.arquivosPorOferta.set(id, m);
  }

  async enfileirarCaptura(id: string, funilUrl: string): Promise<string> {
    const cid = randomUUID();
    this.capturasEnfileiradas.push({ id: cid, url: funilUrl, ofertaId: id });
    return cid;
  }

  async concluir(id: string, r: { capturaId: string | null; totalBytes: number; avisos: string[] }): Promise<void> {
    const l = this.obter(id);
    if (l.status !== "coletando") return;
    l.status = "pronta"; l.capturaId = r.capturaId; l.totalBytes = r.totalBytes; l.avisos = r.avisos;
  }

  async parar(id: string, motivo: string): Promise<void> {
    const l = this.obter(id);
    if (l.status !== "coletando") return;
    l.status = "parou"; l.motivo = motivo;
  }

  async falhar(id: string, motivo: string): Promise<void> {
    const l = this.obter(id);
    if (l.status !== "coletando") return;
    l.status = "falhou"; l.motivo = motivo;
  }

  async retomarParadasPorSessao(): Promise<number> {
    let n = 0;
    for (const l of this.linhas.values()) {
      if (l.status === "parou" && l.motivo === MOTIVO_SESSAO_EXPIRADA) { l.status = "na_fila"; l.motivo = null; l.worker = null; n++; }
    }
    return n;
  }

  async devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas> {
    const r = { devolvidas: 0, falhadas: 0 };
    for (const l of this.linhas.values()) {
      if (l.status !== "coletando") continue;
      if (this.agora() - (l.batimentoEm ?? l.pegoEm ?? 0) <= limiteMs) continue;
      if (l.tentativas >= maxTentativas) { l.status = "falhou"; l.motivo = "Sem batimento do worker; tentativas esgotadas"; r.falhadas++; }
      else {
        l.status = "na_fila"; l.worker = null; l.pegoEm = l.batimentoEm = null; l.progresso = null; l.totalBytes = 0;
        this.arquivosPorOferta.delete(l.id); r.devolvidas++;
      }
    }
    return r;
  }
}
