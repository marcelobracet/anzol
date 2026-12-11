import type { Captura } from "./captura";

export type Posicao = {
  telaId: string;
  // Rótulo da opção que leva a este ramo. null = a tela está em todos os caminhos.
  ramo: string | null;
};

export type Linearizacao = { ordem: Posicao[]; avisos: string[] };

// O Anzol mostra uma lista de etapas; a captura devolve um grafo ("a opção X leva à tela Y").
// 1. Tira checkout e arestas que voltam (ciclo).
// 2. Ordenação topológica (Kahn): uma tela só entra depois de todas as que levam até ela;
//    no empate, vale a ordem em que a captura descobriu a tela.
// 3. Conta caminhos: a tela está em todos os caminhos quando
//    caminhos(início → tela) × caminhos(tela → fim) = caminhos(início → fim).
export function linearizar(captura: Captura): Linearizacao {
  const avisos: string[] = [];
  const descoberta = new Map(captura.telas.map((t, i) => [t.id, i]));
  const inicio = captura.grafo.inicio && descoberta.has(captura.grafo.inicio) ? captura.grafo.inicio : captura.telas[0]?.id;
  if (!inicio) return { ordem: [], avisos: ["Captura sem telas"] };

  const saidas = new Map<string, { para: string; rotulo: string }[]>();
  for (const id of descoberta.keys()) saidas.set(id, []);
  for (const a of captura.grafo.arestas) {
    if (a.de !== a.para && descoberta.has(a.de) && descoberta.has(a.para)) {
      saidas.get(a.de)!.push({ para: a.para, rotulo: a.rotulo });
    }
  }
  for (const lista of saidas.values()) lista.sort((x, y) => descoberta.get(x.para)! - descoberta.get(y.para)!);

  // DFS a partir do início: aresta para uma tela que ainda está na pilha fecha um ciclo e sai.
  const alcancaveis = new Set<string>();
  const naPilha = new Set<string>();
  let ciclos = 0;
  const visitar = (id: string) => {
    alcancaveis.add(id);
    naPilha.add(id);
    saidas.set(
      id,
      saidas.get(id)!.filter((s) => {
        if (naPilha.has(s.para)) {
          ciclos++;
          return false;
        }
        if (!alcancaveis.has(s.para)) visitar(s.para);
        return true;
      }),
    );
    naPilha.delete(id);
  };
  visitar(inicio);
  if (ciclos) avisos.push(`${ciclos} aresta(s) de volta ignorada(s): o funil tinha ciclo`);
  const fora = captura.telas.filter((t) => !alcancaveis.has(t.id)).length;
  if (fora) avisos.push(`${fora} tela(s) sem caminho a partir do início ficaram de fora`);

  // Kahn.
  const entradas = new Map<string, { de: string; rotulo: string }[]>();
  for (const id of alcancaveis) entradas.set(id, []);
  for (const [de, lista] of saidas) {
    if (!alcancaveis.has(de)) continue;
    for (const s of lista) entradas.get(s.para)!.push({ de, rotulo: s.rotulo });
  }
  const grau = new Map([...entradas].map(([id, lista]) => [id, lista.length]));
  const prontas = [inicio];
  const ordem: string[] = [];
  while (prontas.length) {
    prontas.sort((x, y) => descoberta.get(x)! - descoberta.get(y)!);
    const id = prontas.shift()!;
    ordem.push(id);
    for (const s of saidas.get(id)!) {
      grau.set(s.para, grau.get(s.para)! - 1);
      if (grau.get(s.para) === 0) prontas.push(s.para);
    }
  }

  // Contagem de caminhos (cada aresta conta: duas opções para a mesma tela são dois caminhos).
  const ate = new Map<string, number>([[inicio, 1]]);
  for (const id of ordem) {
    if (id !== inicio) ate.set(id, entradas.get(id)!.reduce((soma, e) => soma + ate.get(e.de)!, 0));
  }
  const depois = new Map<string, number>();
  for (const id of [...ordem].reverse()) {
    const lista = saidas.get(id)!;
    depois.set(id, lista.length ? lista.reduce((soma, s) => soma + depois.get(s.para)!, 0) : 1);
  }
  const total = depois.get(inicio)!;

  const comum = (id: string) => ate.get(id)! * depois.get(id)! === total;

  // Num ramo, o rótulo é o da opção que saiu da última tela comum a todos os caminhos.
  const rotuloDoRamo = (id: string): string => {
    let entrada = entradas.get(id)![0];
    while (entrada && !comum(entrada.de)) entrada = entradas.get(entrada.de)![0];
    return entrada?.rotulo ?? "";
  };

  return {
    ordem: ordem.map((telaId) => ({ telaId, ramo: comum(telaId) ? null : rotuloDoRamo(telaId) })),
    avisos,
  };
}
