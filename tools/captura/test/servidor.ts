import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import type { AddressInfo } from "node:net";

const RAIZ = join(import.meta.dirname, "..", "fixtures");
const TIPOS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".gif": "image/gif", ".js": "text/javascript" };

export async function servir(): Promise<{ base: string; fechar: () => Promise<void>; pedidos: string[] }> {
  const pedidos: string[] = [];
  const s: Server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    pedidos.push(path);
    if (path.startsWith("/checkout")) { res.writeHead(200, { "content-type": "text/html" }); return res.end("<h1>CHECKOUT</h1>"); }
    if (path === "/fbevents.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end("window.fbq=function(){}"); }
    const arq = normalize(join(RAIZ, path.endsWith("/") ? path + "index.html" : path));
    if (!arq.startsWith(RAIZ)) { res.writeHead(403); return res.end(); }
    try {
      const corpo = await readFile(arq);
      res.writeHead(200, { "content-type": TIPOS[extname(arq)] ?? "application/octet-stream" });
      res.end(corpo);
    } catch { res.writeHead(404); res.end("não encontrado"); }
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const { port } = s.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, pedidos, fechar: () => new Promise((ok) => s.close(() => ok())) };
}
