import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ArmazenamentoR2, assinarPut, configR2DoAmbiente, tipoDoArquivo } from "../src/fila/armazenamento.ts";

const cfg = { accountId: "acc", accessKeyId: "AKIDEXEMPLO", secretAccessKey: "SEGREDO", bucket: "bucket", publicBaseUrl: "https://media.exemplo.com/" };
const data = new Date("2026-01-15T12:00:00Z");

async function arquivo(nome: string, conteudo: string) {
  const dir = await mkdtemp(join(tmpdir(), "r2-"));
  const p = join(dir, nome);
  await writeFile(p, conteudo);
  return p;
}

test("assinatura SigV4 bate com o vetor fixo (calculado à parte)", () => {
  const h = assinarPut({ url: "https://acc.r2.cloudflarestorage.com/bucket/capturas/abc/captura.json", contentType: "application/json", accessKeyId: "AKIDEXEMPLO", secretAccessKey: "SEGREDO", data });
  assert.equal(h["x-amz-date"], "20260115T120000Z");
  assert.equal(
    h.Authorization,
    "AWS4-HMAC-SHA256 Credential=AKIDEXEMPLO/20260115/auto/s3/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=c7af12a920cd09db2547c7dcadefa99426a3cce86f579e79ae51d46b3a1ea329",
  );
});

test("Content-Type vem da extensão", () => {
  assert.equal(tipoDoArquivo("a/b.PNG"), "image/png");
  assert.equal(tipoDoArquivo("captura.json"), "application/json");
  assert.equal(tipoDoArquivo("x.pdf"), "application/pdf");
  assert.equal(tipoDoArquivo("sem-extensao"), "application/octet-stream");
});

test("PUT certo: URL, headers, Content-Length e corpo; devolve URL pública", async () => {
  const p = await arquivo("001-x.png", "conteudo-do-print");
  let visto: { url: string; init: RequestInit & { duplex?: string } } | undefined;
  let corpo = "";
  const http = (async (url: string, init: RequestInit & { duplex?: string }) => {
    visto = { url, init };
    corpo = await new Response(init.body as ReadableStream).text();
    return new Response("", { status: 200 });
  }) as unknown as typeof fetch;
  const r = await new ArmazenamentoR2(cfg, http, () => data).guardar("capturas/abc/prints/001-x.png", p);
  assert.equal(r, "https://media.exemplo.com/capturas/abc/prints/001-x.png");
  assert.equal(visto!.url, "https://acc.r2.cloudflarestorage.com/bucket/capturas/abc/prints/001-x.png");
  assert.equal(visto!.init.method, "PUT");
  assert.equal(visto!.init.duplex, "half");
  const h = visto!.init.headers as Record<string, string>;
  assert.equal(h["Content-Type"], "image/png");
  assert.equal(h["Content-Length"], String("conteudo-do-print".length));
  assert.match(h.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXEMPLO\/20260115\/auto\/s3\/aws4_request/);
  assert.equal(corpo, "conteudo-do-print");
});

test("chave de oferta (privada) usa o prefixo ofertas/<id>/ e codifica espaços", async () => {
  const p = await arquivo("a.pdf", "x");
  let url = "";
  const http = (async (u: string) => { url = u; return new Response("", { status: 200 }); }) as unknown as typeof fetch;
  await new ArmazenamentoR2(cfg, http, () => data).guardar("ofertas/o1/Criativos/AD 02.pdf", p);
  assert.equal(url, "https://acc.r2.cloudflarestorage.com/bucket/ofertas/o1/Criativos/AD%2002.pdf");
});

test("erro HTTP vira exceção clara", async () => {
  const p = await arquivo("a.json", "{}");
  const http = (async () => new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(new ArmazenamentoR2(cfg, http).guardar("capturas/abc/captura.json", p), /R2: PUT capturas\/abc\/captura\.json respondeu HTTP 403 \(.*AccessDenied/);
});

test("falha de rede e chave inválida viram exceção clara", async () => {
  const p = await arquivo("a.json", "{}");
  const http = (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch;
  await assert.rejects(new ArmazenamentoR2(cfg, http).guardar("capturas/a/b.json", p), /falha de rede.*ECONNRESET/);
  await assert.rejects(new ArmazenamentoR2(cfg, http).guardar("../fora.json", p), /chave inválida/);
});

test("configR2DoAmbiente: completa devolve config, faltando devolve null", () => {
  const env = { R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET: "d", R2_PUBLIC_BASE_URL: "https://e" };
  assert.deepEqual(configR2DoAmbiente(env), { accountId: "a", accessKeyId: "b", secretAccessKey: "c", bucket: "d", publicBaseUrl: "https://e" });
  assert.equal(configR2DoAmbiente({ ...env, R2_BUCKET: "" }), null);
});
