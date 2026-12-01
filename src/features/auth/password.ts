import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt (nativo do Node, sem dependência): memory-hard, recomendado pela OWASP com N=2^17, r=8, p=1.
// Formato guardado: scrypt$N$r$p$salBase64$hashBase64. Os parâmetros vão junto para dar para subir o
// custo no futuro sem invalidar as senhas já salvas.
const DEFAULT_COST = 2 ** 17;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 128; // limite de entrada: evita gastar CPU com senha gigante

export type HashOptions = { cost?: number };

function derive(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  // maxmem precisa cobrir 128 * N * r bytes; o padrão do Node (32 MB) não basta para N=2^17.
  const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r };
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, options, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string, { cost = DEFAULT_COST }: HashOptions = {}): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, cost, BLOCK_SIZE, PARALLELISM);
  return ["scrypt", cost, BLOCK_SIZE, PARALLELISM, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltB64, keyB64] = stored.split("$");
  const N = Number(n), R = Number(r), P = Number(p);
  if (scheme !== "scrypt" || !saltB64 || !keyB64 || ![N, R, P].every(Number.isInteger)) return false;
  const expected = Buffer.from(keyB64, "base64");
  if (expected.length !== KEY_LENGTH) return false;
  try {
    const actual = await derive(password, Buffer.from(saltB64, "base64"), N, R, P);
    return timingSafeEqual(actual, expected);
  } catch {
    return false; // parâmetros corrompidos no banco: trata como senha errada
  }
}

/** Mensagem para a tela, ou null se a senha serve. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > MAX_PASSWORD) return `A senha pode ter no máximo ${MAX_PASSWORD} caracteres.`;
  return null;
}
