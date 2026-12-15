import { describe, expect, it } from "vitest";
import { parseRichText } from "./rich-text";

describe("parseRichText", () => {
  it("texto simples vira um parágrafo de uma linha", () => {
    expect(parseRichText("Olá")).toEqual([[[{ type: "text", text: "Olá" }]]]);
  });

  it("reconhece negrito, itálico e destaque", () => {
    expect(parseRichText("a **b** _c_ *d* ==e==")).toEqual([
      [
        [
          { type: "text", text: "a " },
          { type: "strong", text: "b" },
          { type: "text", text: " " },
          { type: "em", text: "c" },
          { type: "text", text: " " },
          { type: "em", text: "d" },
          { type: "text", text: " " },
          { type: "mark", text: "e" },
        ],
      ],
    ]);
  });

  it("quebra de linha separa linhas e linha em branco separa parágrafos", () => {
    const result = parseRichText("um\ndois\n\ntrês");
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveLength(2);
    expect(result[1]).toEqual([[{ type: "text", text: "três" }]]);
  });

  it("marcadores sem fechamento ficam como texto", () => {
    expect(parseRichText("2 ** 3")).toEqual([[[{ type: "text", text: "2 ** 3" }]]]);
  });

  it("nunca interpreta HTML: tags ficam como texto", () => {
    expect(parseRichText("<script>x</script>")).toEqual([[[{ type: "text", text: "<script>x</script>" }]]]);
  });

  it("vazio não gera parágrafos", () => {
    expect(parseRichText("  \n\n ")).toEqual([]);
  });
});

describe("parseRichText: formatação de trecho", () => {
  const one = (s: string) => parseRichText(s)[0][0];

  it("sublinhado e riscado", () => {
    expect(one("a ++b++ ~~c~~")).toEqual([
      { type: "text", text: "a " },
      { type: "underline", text: "b" },
      { type: "text", text: " " },
      { type: "strike", text: "c" },
    ]);
  });

  it("cor por trecho só com hex válido", () => {
    expect(one("[cor=#ff0000]oi[/cor]")).toEqual([{ type: "color", text: "oi", color: "#ff0000" }]);
    expect(one("[cor=red]oi[/cor]")).toEqual([{ type: "text", text: "[cor=red]oi[/cor]" }]);
    expect(one("[cor=#ff0000;x:y]oi[/cor]")[0].type).toBe("text");
  });

  it("link aceita só https", () => {
    expect(one("[veja](https://exemplo.com/a)")).toEqual([{ type: "link", text: "veja", href: "https://exemplo.com/a" }]);
    for (const bad of ["[x](http://exemplo.com)", "[x](javascript:alert(1))", "[x](data:text/html,a)", "[x](//exemplo.com)"]) {
      expect(one(bad).every((n) => n.type === "text")).toBe(true);
    }
  });

  it("link com usuário e senha é recusado", () => {
    expect(one("[x](https://user:pw@exemplo.com)").every((n) => n.type === "text")).toBe(true);
  });

  it("aninha formatações", () => {
    const [node] = one("**++x++**");
    expect(node).toMatchObject({ type: "strong", children: [{ type: "underline", text: "x" }] });
  });

  it("HTML dentro das marcas continua texto", () => {
    expect(one('[<img src=x onerror=1>](https://a.com)')[0]).toMatchObject({ type: "link", text: "<img src=x onerror=1>" });
    expect(one("++<b>x</b>++")[0]).toMatchObject({ type: "underline", text: "<b>x</b>" });
  });
});
