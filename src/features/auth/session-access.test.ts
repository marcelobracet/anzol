import { describe, expect, it } from "vitest";
import { createSessionToken } from "./session";
import { emailFromSession } from "./session-access";

const SECRET = "s".repeat(32);

describe("emailFromSession", () => {
  it("aceita sessão válida de e-mail que está na lista", async () => {
    const token = await createSessionToken("rafael.harus@gmail.com", SECRET);
    expect(await emailFromSession(token, { secret: SECRET, allowedEmails: ["rafael.harus@gmail.com"] })).toBe("rafael.harus@gmail.com");
  });

  it("corta quem saiu da lista mesmo com o cookie ainda válido", async () => {
    const token = await createSessionToken("rafael.harus@gmail.com", SECRET);
    expect(await emailFromSession(token, { secret: SECRET, allowedEmails: ["marcelo.bracet1@gmail.com"] })).toBeNull();
  });

  it("sem cookie ou com cookie inválido, ninguém entra", async () => {
    expect(await emailFromSession(undefined, { secret: SECRET, allowedEmails: ["a@b.com"] })).toBeNull();
    expect(await emailFromSession("abc.def.ghi", { secret: SECRET, allowedEmails: ["a@b.com"] })).toBeNull();
  });
});
