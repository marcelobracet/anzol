import { describe, expect, it } from "vitest";
import { availableVariables, variableMarkup } from "../runtime/variables";
import { colorMarks, insertAt, linkMarkup, MARKS, wrapSelection } from "./rich-text-edit";

describe("rich-text-edit", () => {
  it("envolve a seleção e mantém ela selecionada", () => {
    const edit = wrapSelection("Olá mundo", 4, 9, ...MARKS.bold);
    expect(edit).toEqual({ value: "Olá **mundo**", selectionStart: 6, selectionEnd: 11 });
  });
  it("sem seleção insere um texto de exemplo", () => {
    expect(wrapSelection("", 0, 0, ...MARKS.underline).value).toBe("++texto++");
  });
  it("cor e link", () => {
    expect(wrapSelection("a", 0, 1, ...colorMarks("#ff0000")).value).toBe("[cor=#ff0000]a[/cor]");
    expect(linkMarkup("https://a.com", "oi")).toBe("[oi](https://a.com)");
    expect(linkMarkup("http://a.com", "oi")).toBeUndefined();
    expect(linkMarkup("javascript:alert(1)", "oi")).toBeUndefined();
  });
  it("insere dado no cursor", () => {
    expect(insertAt("Oi !", 3, 3, variableMarkup("lead.firstName", "amiga")).value).toBe("Oi {{lead.firstName|amiga}}!");
    expect(variableMarkup("lead.firstName", "")).toBe("{{lead.firstName}}");
    expect(variableMarkup("lead.firstName", "a|{b}")).toBe("{{lead.firstName|ab}}");
  });
  it("lista só respostas de perguntas anteriores", () => {
    const q = (id: string) => ({ id, type: "question", name: id }) as never;
    const steps = [q("q_um"), { id: "info1", type: "info" } as never, q("q_dois"), q("q_tres")];
    const tokens = availableVariables(steps, "q_dois").map((v) => v.token);
    expect(tokens).toEqual(["lead.firstName", "answer.q_um"]);
  });
});
