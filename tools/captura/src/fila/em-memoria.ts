import { randomUUID } from "node:crypto";
import type { LimitesPedido, Pedido, RepositorioCapturas, ResultadoCaptura, StatusCaptura, TelaGravada, TravadasDevolvidas } from "./repositorio.ts";

export interface LinhaCaptura {
  id: string;
  url: string;
  idioma: string | null;
  nomeInterno: string | null;
  limites: LimitesPedido;
  status: StatusCaptura;
  worker: string | null;
  tentativas: number;
  pegoEm: number | null;
  batimentoEm: number | null;
  avisos: string[];
  contagens: Record<string, unknown>;
  resultado: unknown;
  erro: string | null;
  criadoEm: number;
}

/** Repositório em memória, para testes. Tudo é síncrono por dentro, então `pegarProximo` é atômico. */
export class RepositorioEmMemoria implements RepositorioCapturas {
  private linhas = new Map<string, LinhaCaptura>();
  private telasPorCaptura = new Map<string, Map<number, TelaGravada>>();

  /** `agora` pode ser trocado nos testes para simular a passagem do tempo. */
  constructor(public agora: () => number = Date.now) {}

  criar(p: { url: string; idioma?: string; nomeInterno?: string; limites?: LimitesPedido }): string {
    const id = randomUUID();
    this.linhas.set(id, {
      id, url: p.url, idioma: p.idioma ?? null, nomeInterno: p.nomeInterno ?? null, limites: p.limites ?? {},
      status: "na_fila", worker: null, tentativas: 0, pegoEm: null, batimentoEm: null,
      avisos: [], contagens: {}, resultado: null, erro: null, criadoEm: this.agora(),
    });
    return id;
  }

  obter(id: string): LinhaCaptura {
    const l = this.linhas.get(id);
    if (!l) throw new Error(`captura ${id} não existe`);
    return l;
  }

  /** Telas gravadas, em ordem. */
  telas(id: string): { ordem: number; tela: TelaGravada }[] {
    return [...(this.telasPorCaptura.get(id) ?? [])].map(([ordem, tela]) => ({ ordem, tela })).sort((a, b) => a.ordem - b.ordem);
  }

  cancelar(id: string): void {
    const l = this.obter(id);
    if (l.status === "na_fila" || l.status === "capturando") l.status = "cancelada";
  }

  async pegarProximo(worker: string): Promise<Pedido | null> {
    const proxima = [...this.linhas.values()].filter((l) => l.status === "na_fila").sort((a, b) => a.criadoEm - b.criadoEm)[0];
    if (!proxima) return null;
    proxima.status = "capturando"; proxima.worker = worker; proxima.tentativas += 1;
    proxima.pegoEm = proxima.batimentoEm = this.agora();
    return { id: proxima.id, url: proxima.url, idioma: proxima.idioma, nomeInterno: proxima.nomeInterno, limites: proxima.limites, tentativas: proxima.tentativas };
  }

  async registrarTela(id: string, indice: number, tela: TelaGravada): Promise<void> {
    const mapa = this.telasPorCaptura.get(id) ?? new Map<number, TelaGravada>();
    mapa.set(indice, tela);
    this.telasPorCaptura.set(id, mapa);
  }

  async batimento(id: string): Promise<void> {
    const l = this.obter(id);
    if (l.status === "capturando") l.batimentoEm = this.agora();
  }

  async concluir(id: string, resultado: ResultadoCaptura): Promise<void> {
    const l = this.obter(id);
    if (l.status !== "capturando") return;
    l.status = resultado.status; l.avisos = resultado.avisos; l.contagens = resultado.contagens; l.resultado = resultado.captura ?? null;
  }

  async falhar(id: string, erro: string): Promise<void> {
    const l = this.obter(id);
    if (l.status !== "capturando") return;
    l.status = "falhou"; l.erro = erro;
  }

  async estaCancelada(id: string): Promise<boolean> {
    return this.obter(id).status === "cancelada";
  }

  async devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas> {
    const r = { devolvidas: 0, falhadas: 0 };
    for (const l of this.linhas.values()) {
      if (l.status !== "capturando") continue;
      if (this.agora() - (l.batimentoEm ?? l.pegoEm ?? 0) <= limiteMs) continue;
      if (l.tentativas >= maxTentativas) {
        l.status = "falhou"; l.erro = "Sem batimento do worker; tentativas esgotadas"; r.falhadas++;
      } else {
        l.status = "na_fila"; l.worker = null; l.pegoEm = l.batimentoEm = null; l.avisos = [];
        this.telasPorCaptura.delete(l.id); r.devolvidas++;
      }
    }
    return r;
  }
}
