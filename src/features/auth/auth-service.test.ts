import { beforeEach, describe, expect, it } from "vitest";
import { createAuthService, LOGIN_LIMITS, type AuthService } from "./auth-service";
import { createInMemoryAuthStore } from "./in-memory-store";

const ALLOWED = ["marcelo.bracet1@gmail.com", "joaoviniciusvitral@hotmail.com"];
const IP = "203.0.113.7";
let now: Date;
let service: AuthService;

beforeEach(() => {
  now = new Date("2026-12-01T12:00:00Z");
  const store = createInMemoryAuthStore();
  service = createAuthService({
    users: store.users,
    failures: store.failures,
    allowedEmails: ALLOWED,
    clock: () => now,
    hashOptions: { cost: 2 ** 10 },
  });
});

describe("cadastro", () => {
  it("só e-mail da lista cria conta (sem diferenciar maiúsculas e espaços)", async () => {
    expect(await service.signUp("  JoaoViniciusVitral@Hotmail.com ", "senha-boa-123", IP)).toEqual({ ok: true, email: "joaoviniciusvitral@hotmail.com" });
    expect(await service.signUp("intruso@gmail.com", "senha-boa-123", IP)).toEqual({ ok: false, error: "not_allowed" });
  });

  it("recusa senha fraca e conta repetida", async () => {
    expect(await service.signUp(ALLOWED[0], "curta", IP)).toEqual({ ok: false, error: "weak_password" });
    await service.signUp(ALLOWED[0], "senha-boa-123", IP);
    expect(await service.signUp(ALLOWED[0], "outra-senha-456", IP)).toEqual({ ok: false, error: "already_exists" });
  });
});

describe("cadastro: limite por IP", () => {
  it(`bloqueia o IP após ${LOGIN_LIMITS.signUpPerIp} cadastros recusados (varredura da lista)`, async () => {
    for (let i = 0; i < LOGIN_LIMITS.signUpPerIp; i++) await service.signUp(`chute${i}@gmail.com`, "senha-boa-123", IP);
    expect(await service.signUp(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: false, error: "rate_limited" });
    expect(await service.signUp(ALLOWED[0], "senha-boa-123", "192.0.2.9")).toEqual({ ok: true, email: ALLOWED[0] });
  });
});

describe("login", () => {
  beforeEach(async () => {
    await service.signUp(ALLOWED[0], "senha-boa-123", IP);
  });

  it("senha certa entra; errada e e-mail desconhecido dão o mesmo erro", async () => {
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: true, email: ALLOWED[0] });
    expect(await service.logIn(ALLOWED[0], "senha-errada-1", IP)).toEqual({ ok: false, error: "invalid_credentials" });
    expect(await service.logIn("ninguem@gmail.com", "senha-boa-123", IP)).toEqual({ ok: false, error: "invalid_credentials" });
  });

  it("e-mail tirado da lista perde o acesso mesmo com a conta criada", async () => {
    const store = createInMemoryAuthStore();
    const before = createAuthService({ users: store.users, failures: store.failures, allowedEmails: ALLOWED, clock: () => now, hashOptions: { cost: 2 ** 10 } });
    await before.signUp(ALLOWED[1], "senha-boa-123", IP);
    const after = createAuthService({ users: store.users, failures: store.failures, allowedEmails: [ALLOWED[0]], clock: () => now, hashOptions: { cost: 2 ** 10 } });
    expect(await after.logIn(ALLOWED[1], "senha-boa-123", IP)).toEqual({ ok: false, error: "invalid_credentials" });
  });

  it(`bloqueia o e-mail após ${LOGIN_LIMITS.perEmail} erros na janela, mesmo com a senha certa`, async () => {
    for (let i = 0; i < LOGIN_LIMITS.perEmail; i++) await service.logIn(ALLOWED[0], `errada-${i}-xxxx`, `198.51.100.${i}`);
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: false, error: "rate_limited" });
  });

  it("libera de novo quando a janela passa", async () => {
    for (let i = 0; i < LOGIN_LIMITS.perEmail; i++) await service.logIn(ALLOWED[0], `errada-${i}-xxxx`, IP);
    now = new Date(now.getTime() + LOGIN_LIMITS.windowMs + 1000);
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: true, email: ALLOWED[0] });
  });

  it(`bloqueia o IP após ${LOGIN_LIMITS.perIp} erros, em e-mails variados`, async () => {
    for (let i = 0; i < LOGIN_LIMITS.perIp; i++) await service.logIn(`alvo${i}@gmail.com`, "qualquer-coisa", IP);
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: false, error: "rate_limited" });
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", "192.0.2.1")).toEqual({ ok: true, email: ALLOWED[0] });
  });

  it("login certo zera os erros do e-mail", async () => {
    for (let i = 0; i < LOGIN_LIMITS.perEmail - 1; i++) await service.logIn(ALLOWED[0], `errada-${i}-xxxx`, IP);
    await service.logIn(ALLOWED[0], "senha-boa-123", IP);
    for (let i = 0; i < LOGIN_LIMITS.perEmail - 1; i++) await service.logIn(ALLOWED[0], `errada-${i}-yyyy`, IP);
    expect(await service.logIn(ALLOWED[0], "senha-boa-123", IP)).toEqual({ ok: true, email: ALLOWED[0] });
  });
});

describe("acesso de sessão já aberta", () => {
  it("vale só para e-mail que continua na lista", () => {
    expect(service.isAllowed("Marcelo.Bracet1@gmail.com")).toBe(true);
    expect(service.isAllowed("intruso@gmail.com")).toBe(false);
  });
});
