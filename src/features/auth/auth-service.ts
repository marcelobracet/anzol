import { hashPassword, passwordProblem, verifyPassword, type HashOptions } from "./password";
import type { LoginFailureRepository, StudioUserRepository } from "./repository";

export const LOGIN_LIMITS = {
  windowMs: 15 * 60 * 1000,
  perEmail: 5, // protege a conta de quem chuta senha
  perIp: 20, // protege a lista de quem varre e-mails
  signUpPerIp: 10, // cadastros recusados por IP: dificulta descobrir quem está na lista
} as const;

export type SignUpResult = { ok: true; email: string } | { ok: false; error: "not_allowed" | "weak_password" | "already_exists" | "rate_limited" };
export type LogInResult = { ok: true; email: string } | { ok: false; error: "invalid_credentials" | "rate_limited" };

type Deps = {
  users: StudioUserRepository;
  failures: LoginFailureRepository;
  allowedEmails: readonly string[];
  clock?: () => Date;
  hashOptions?: HashOptions;
};

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

// Hash fixo para gastar o mesmo tempo quando o e-mail não tem conta: não dá para descobrir
// pelo tempo de resposta quem já se cadastrou.
let dummyHash: Promise<string> | null = null;

export function createAuthService({ users, failures, allowedEmails, clock = () => new Date(), hashOptions }: Deps) {
  const allowed = new Set(allowedEmails.map(normalizeEmail));
  const isAllowed = (email: string) => allowed.has(normalizeEmail(email));

  async function signUp(rawEmail: string, password: string, ip: string): Promise<SignUpResult> {
    const email = normalizeEmail(rawEmail);
    const now = clock();
    const ipKey = `signup-ip:${ip}`;
    const recent = await failures.count(ipKey, new Date(now.getTime() - LOGIN_LIMITS.windowMs));
    if (recent >= LOGIN_LIMITS.signUpPerIp) return { ok: false, error: "rate_limited" };
    if (passwordProblem(password)) return { ok: false, error: "weak_password" };

    const refuse = async (error: "not_allowed" | "already_exists"): Promise<SignUpResult> => {
      await failures.record(ipKey, now);
      return { ok: false, error };
    };
    if (!isAllowed(email)) return refuse("not_allowed");
    if (await users.findByEmail(email)) return refuse("already_exists");
    const created = await users.create({ email, passwordHash: await hashPassword(password, hashOptions), createdAt: now });
    return created ? { ok: true, email } : refuse("already_exists");
  }

  async function logIn(rawEmail: string, password: string, ip: string): Promise<LogInResult> {
    const email = normalizeEmail(rawEmail);
    const now = clock();
    const since = new Date(now.getTime() - LOGIN_LIMITS.windowMs);
    const emailKey = `email:${email}`;
    const ipKey = `ip:${ip}`;
    const [byEmail, byIp] = await Promise.all([failures.count(emailKey, since), failures.count(ipKey, since)]);
    if (byEmail >= LOGIN_LIMITS.perEmail || byIp >= LOGIN_LIMITS.perIp) return { ok: false, error: "rate_limited" };

    const user = isAllowed(email) ? await users.findByEmail(email) : null;
    dummyHash ??= hashPassword("senha-que-nao-existe", hashOptions);
    const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !valid) {
      await Promise.all([failures.record(emailKey, now), failures.record(ipKey, now)]);
      return { ok: false, error: "invalid_credentials" };
    }
    await failures.clear(emailKey);
    return { ok: true, email };
  }

  return { signUp, logIn, isAllowed };
}

export type AuthService = ReturnType<typeof createAuthService>;
