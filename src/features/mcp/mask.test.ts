import { describe, expect, it } from "vitest";
import { maskEmail, maskPhone, presentLead } from "./mask";

describe("máscara do lead", () => {
  it("e-mail", () => {
    expect(maskEmail("joao@gmail.com")).toBe("j***@g***.com");
    expect(maskEmail("sem-arroba")).toBe("***");
  });

  it("telefone guarda país e 2 últimos dígitos", () => {
    expect(maskPhone("+5511987654321")).toBe("+55 *********21");
    expect(maskPhone("123")).toBe("***");
  });

  it("só o primeiro nome; completo só quando pedido", () => {
    const lead = { name: "Maria da Silva", email: "maria@hotmail.com", phone: "+5521999990000" };
    expect(presentLead(lead, false)).toEqual({ nome: "Maria", email: "m***@h***.com", telefone: "+55 *********00" });
    expect(presentLead(lead, true)).toEqual({ nome: "Maria da Silva", email: "maria@hotmail.com", telefone: "+5521999990000" });
    expect(presentLead(null, true)).toBeNull();
  });
});
