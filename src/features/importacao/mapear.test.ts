import { describe, expect, it } from "vitest";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { parseDocument } from "@/features/quiz/document/schema";
import { Capturada } from "./captura";
import { capturaRamificada, midiaGuardada } from "./fixtures";
import { mapearCaptura, montarNome } from "./mapear";

let n = 0;
const gerarId = () => `id${String(++n).padStart(4, "0")}`;
const guardadas = (url: string) => (url.endsWith(".gif") ? midiaGuardada("carregando", true) : url.endsWith(".svg") ? null : midiaGuardada(url.split("/").pop()!));
const rodar = (opcoes: Partial<Parameters<typeof mapearCaptura>[1]> = {}) => mapearCaptura(capturaRamificada(), { modoNavegacao: "ramificar", gerarId, resolverMidia: (m) => guardadas(m.url), ...opcoes });
const doc = (r: ReturnType<typeof rodar>) => {
  const p = parseDocument({ schemaVersion: 1, theme: { colors: { primary: "#2563EB", background: "#FFFFFF", surface: "#F4F4F5", text: "#18181B", accent: "#F59E0B" }, font: "inter", radius: 12 }, steps: r.etapas });
  if (!p.success) throw new Error(JSON.stringify(p.issues));
  return p.data;
};

describe("mapearCaptura", () => {
  it("a captura de teste passa no formato esperado", () => {
    expect(Capturada.safeParse(capturaRamificada()).success).toBe(true);
  });

  it("converge depois de todos os ramos e preserva ordem, textos e opções", () => {
    const r = rodar();
    expect(r.navegacao.sequencia.map((s) => s.telaId)).toEqual(["inicio", "q_a", "q_b", "prova", "lead"]);
    const [q1, qa] = r.etapas;
    expect(q1).toMatchObject({ type: "question", title: "Qual seu objetivo?", subtitle: "Escolha uma opção." });
    expect(q1.type === "question" && q1.options.map((o) => o.label)).toEqual(["Emagrecer", "Ganhar massa"]);
    expect(qa.type === "question" && qa.options.map((o) => o.label)).toEqual(["5 kg", "10 kg"]);
    expect(() => doc(r)).not.toThrow();
  });

  it("marca imagem, GIF, número e ramificação no nome da etapa", () => {
    const r = rodar();
    const nome = (i: number) => r.etapas[i].name;
    expect(nome(0)).toContain("[SEM EQUIVALENTE: ramificação de 2]");
    expect(nome(1)).toMatch(/\[IMG: 01-foto\] \[IMG: 02-carregando\]/);
    expect(nome(1)).toContain("[RAMO: Emagrecer]");
    expect(nome(2)).toContain("[RAMO: Ganhar massa]");
    expect(nome(3)).toContain("[TROCAR]");
    expect(nome(3)).toContain("[IMG: 03-mae]");
    expect(r.etapas.every((e) => e.name.length <= 80)).toBe(true);
    expect(r.relatorio[0].situacao).toBe("sem-suporte");
  });

  it("guarda a mídia já enviada; sem ela fica só a marcação e o aviso", () => {
    const r = rodar();
    const qa = r.etapas[1];
    expect(qa.type === "question" && qa.media).toMatchObject({ kind: "animated" }); // o svg não foi guardado; o GIF é a primeira mídia disponível
    const info = r.etapas[3];
    expect(info.type === "info" && info.media).toMatchObject({ kind: "image", publicId: "anzol/original/c1/mae.png" });
    expect(r.avisos.some((a) => a.includes("Mídia não guardada") && a.includes("foto.svg"))).toBe(true);
    const sem = rodar({ resolverMidia: undefined });
    expect(sem.etapas[3].type === "info" && sem.etapas[3].media).toBeUndefined();
  });

  it("avisa de animação sem equivalente e do checkout, sem copiar link", () => {
    const r = rodar();
    expect(r.avisos.some((a) => a.includes("pulsar") && a.includes("1500"))).toBe(true);
    expect(JSON.stringify(r)).not.toContain("pay.example/");
    expect(r.avisos.some((a) => a.includes("checkout"))).toBe(true);
  });

  it("formulário de dados pessoais vira leadForm e avisa que a captura parou", () => {
    const r = rodar();
    const lead = r.etapas[4];
    expect(lead.type).toBe("leadForm");
    if (lead.type === "leadForm") {
      expect(lead.fields.name).toMatchObject({ enabled: true, required: true, label: "Seu nome" });
      expect(lead.fields.email.enabled).toBe(true);
      expect(lead.fields.phone.enabled).toBe(false);
      expect(lead.ctaLabel).toBe("Enviar");
    }
    expect(r.relatorio[4].avisos.join(" ")).toContain("parou aqui");
  });

  it("encaixar: mesma ordem, sem marca de ramo, com aviso de achatamento", () => {
    const r = rodar({ modoNavegacao: "encaixar" });
    expect(r.etapas.some((e) => e.name.includes("RAMO") || e.name.includes("ramificação"))).toBe(false);
    expect(r.avisos.some((a) => a.includes("achatada"))).toBe(true);
    expect(r.navegacao.ramificacoes).toHaveLength(1);
    expect(r.navegacao.ramificacoes[0].opcoes.map((o) => o.paraEtapaId)).toEqual([r.etapas[1].id, r.etapas[2].id]);
  });

  it("subconjunto de telas: só as escolhidas, na ordem do grafo", () => {
    const r = rodar({ telas: ["prova", "q_b"], modoNavegacao: "encaixar" });
    expect(r.navegacao.sequencia.map((s) => s.telaId)).toEqual(["q_b", "prova"]);
    expect(r.etapas).toHaveLength(2);
  });

  it("tela com vídeo, campo livre e Lottie vira informação com SEM EQUIVALENTE", () => {
    const c = capturaRamificada();
    c.telas.push({ ...c.telas[2], id: "v", textos: ["Assista", "Idade"], clicaveis: [], campos: [{ tag: "input", tipo: "number", nome: "idade", placeholder: "", obrigatorio: false }], midias: ["https://original.example/v.mp4", "https://original.example/a.lottie"] });
    c.midias.push({ url: "https://original.example/v.mp4", tipo: "video", largura: 1, altura: 1, arquivo: null, bytes: null, telas: ["v"] }, { url: "https://original.example/a.lottie", tipo: "lottie", largura: 1, altura: 1, arquivo: null, bytes: null, telas: ["v"] });
    const e = mapearCaptura(c, { modoNavegacao: "encaixar", telas: ["v"], gerarId }).etapas[0];
    expect(e.type).toBe("info");
    expect(e.name).toMatch(/\[SEM EQUIVALENTE: vídeo, Lottie, campo livre idade\]/);
  });

  it("tela de carregamento vira loading", () => {
    const c = capturaRamificada();
    c.telas.push({ ...c.telas[2], id: "l", textos: ["Analisando suas respostas", "Calculando seu plano"], clicaveis: [], midias: [], animacoes: [{ elemento: "div", tipo: "css-animation", nome: "g", duracaoMs: 4000 }] });
    const e = mapearCaptura(c, { modoNavegacao: "encaixar", telas: ["l"], gerarId }).etapas[0];
    expect(e).toMatchObject({ type: "loading", title: "Analisando suas respostas", messages: [{ text: "Calculando seu plano", durationMs: 4000 }] });
  });

  it("a tela que leva ao checkout vira resultado, sem oferta", () => {
    const c = capturaRamificada();
    c.telas.push({ ...c.telas[3], id: "oferta", textos: ["Seu plano", "Quero agora"], clicaveis: [{ rotulo: "Quero agora", tag: "a", destino: "checkout" }], midias: [] });
    c.grafo.arestas.push({ de: "oferta", para: "checkout:pay.example", rotulo: "Quero agora", acao: "continuar" });
    const r = mapearCaptura(c, { modoNavegacao: "encaixar", telas: ["oferta"], gerarId });
    expect(r.etapas[0]).toMatchObject({ type: "result", ctaLabel: "Quero agora" });
  });

  it("nome nunca corta a marcação", () => {
    const nome = montarNome("x".repeat(200), ["[IMG: 01-foto]", "[TROCAR]"]);
    expect(nome.length).toBeLessThanOrEqual(80);
    expect(nome.endsWith("[IMG: 01-foto] [TROCAR]")).toBe(true);
  });

  it("trava de publicação enquanto houver marcação", () => {
    const d = doc(rodar());
    const codes = validateForPublish(d).filter((i) => i.code === "step-marked");
    expect(codes.map((c) => c.stepId)).toEqual(d.steps.filter((s) => /\[(IMG|TROCAR|SEM EQUIVALENTE)/i.test(s.name)).map((s) => s.id));
    expect(codes.length).toBeGreaterThan(0);
    const limpo = structuredClone(d);
    limpo.steps.forEach((s) => (s.name = s.name.replace(/\s*\[[^\]]*\]/g, "")));
    expect(validateForPublish(limpo).some((i) => i.code === "step-marked")).toBe(false);
  });
});
