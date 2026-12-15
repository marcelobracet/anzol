import { describe, expect, it } from "vitest";
import { enderecoCurto, IDIOMA_PADRAO, LIMITES_PADRAO, validarLinkFunil, validarPedidoCaptura } from "./link";

describe("validarLinkFunil", () => {
  it("aceita https público e tira espaços", () => {
    const r = validarLinkFunil("  https://nutribebe.com.br/metodo/  ");
    expect(r).toEqual({ success: true, data: "https://nutribebe.com.br/metodo/" });
  });

  it("pede o link quando vem vazio ou não é texto", () => {
    for (const v of ["", "   ", undefined, null, 42]) expect(validarLinkFunil(v).success).toBe(false);
  });

  it("recusa o que não é link", () => {
    const r = validarLinkFunil("nutribebe");
    expect(r).toMatchObject({ success: false, error: expect.stringContaining("link") });
  });

  it("só https", () => {
    expect(validarLinkFunil("http://exemplo.com/quiz")).toMatchObject({ success: false, error: expect.stringContaining("https") });
    expect(validarLinkFunil("javascript:alert(1)").success).toBe(false);
    expect(validarLinkFunil("file:///etc/passwd").success).toBe(false);
  });

  it("não deixa o worker abrir endereço local nem IP", () => {
    for (const u of ["https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://[::1]/x", "https://servidor/x", "https://nas.local/x", "https://api.internal/x"]) {
      expect(validarLinkFunil(u).success, u).toBe(false);
    }
  });

  it("recusa usuário e senha no link", () => {
    expect(validarLinkFunil("https://user:pass@exemplo.com/quiz").success).toBe(false);
  });
});

describe("validarPedidoCaptura", () => {
  it("usa idioma e limites padrão", () => {
    const r = validarPedidoCaptura({ url: "https://exemplo.com/quiz" });
    expect(r).toEqual({ success: true, data: { url: "https://exemplo.com/quiz", idioma: IDIOMA_PADRAO, nomeInterno: null, limites: { ...LIMITES_PADRAO } } });
  });

  it("aceita limites como texto de formulário e nome interno", () => {
    const r = validarPedidoCaptura({ url: "https://exemplo.com/q", idioma: "pt-BR", nome: "  Meu quiz ", maxTelas: "25", maxCaminhos: "100", maxArquivoMb: "5" });
    expect(r).toMatchObject({ success: true, data: { idioma: "pt-BR", nomeInterno: "Meu quiz", limites: { maxTelas: 25, maxCaminhos: 100, maxArquivoMb: 5 } } });
  });

  it("campo de limite em branco volta ao padrão", () => {
    const r = validarPedidoCaptura({ url: "https://exemplo.com/q", maxTelas: "" });
    expect(r).toMatchObject({ success: true, data: { limites: { maxTelas: LIMITES_PADRAO.maxTelas } } });
  });

  it("recusa limite fora da faixa ou quebrado e diz qual", () => {
    for (const maxTelas of ["0", "-3", "abc", "1.5", "9999"]) {
      expect(validarPedidoCaptura({ url: "https://exemplo.com/q", maxTelas })).toMatchObject({ success: false, error: expect.stringContaining("Máx. de telas") });
    }
    expect(validarPedidoCaptura({ url: "https://exemplo.com/q", maxArquivoMb: "500" })).toMatchObject({ success: false, error: expect.stringContaining("por arquivo") });
  });

  it("recusa idioma desconhecido e nome grande demais", () => {
    expect(validarPedidoCaptura({ url: "https://exemplo.com/q", idioma: "klingon" }).success).toBe(false);
    expect(validarPedidoCaptura({ url: "https://exemplo.com/q", nome: "x".repeat(121) }).success).toBe(false);
  });

  it("o erro do link vem primeiro", () => {
    expect(validarPedidoCaptura({ url: "", maxTelas: "0" })).toMatchObject({ success: false, error: expect.stringContaining("link") });
  });
});

describe("enderecoCurto", () => {
  it("sem protocolo, sem www e sem barra final do início", () => {
    expect(enderecoCurto("https://www.nutribebe.com.br/")).toBe("nutribebe.com.br");
    expect(enderecoCurto("https://nutribebe.com.br/metodo/")).toBe("nutribebe.com.br/metodo/");
    expect(enderecoCurto("lixo")).toBe("lixo");
  });
});
