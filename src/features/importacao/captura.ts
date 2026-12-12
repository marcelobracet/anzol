import { z } from "zod";

// Espelho do formato de `tools/captura/src/esquema.ts` (o app não importa de `tools/`, que tem pacote próprio).
// `captura.test.ts` confere que o que a ferramenta gera passa aqui.
export const Midia = z.object({
  url: z.string(),
  tipo: z.enum(["imagem", "gif", "video", "lottie", "fonte"]),
  largura: z.number().nullable(),
  altura: z.number().nullable(),
  arquivo: z.string().nullable(),
  bytes: z.number().nullable(),
  telas: z.array(z.string()),
});

export const Tela = z.object({
  id: z.string(),
  url: z.string(),
  titulo: z.string(),
  textos: z.array(z.string()),
  clicaveis: z.array(z.object({ rotulo: z.string(), tag: z.string(), destino: z.enum(["interno", "checkout", "externo", "nenhum"]) })),
  campos: z.array(z.object({ tag: z.string(), tipo: z.string(), nome: z.string(), placeholder: z.string(), obrigatorio: z.boolean() })),
  midias: z.array(z.string()),
  animacoes: z.array(z.object({ elemento: z.string(), tipo: z.enum(["css-animation", "css-transition"]), nome: z.string().nullable(), duracaoMs: z.number() })),
  cores: z.array(z.string()).default([]),
  fontes: z.array(z.string()).default([]),
  print: z.string().nullable().default(null),
});

export const Capturada = z.object({
  versao: z.literal(1),
  origem: z.string(),
  capturadoEm: z.string(),
  idioma: z.object({ detectado: z.string(), metodo: z.string() }),
  telas: z.array(Tela),
  grafo: z.object({
    inicio: z.string().nullable(),
    nos: z.array(z.object({ id: z.string(), tipo: z.enum(["tela", "checkout"]), dominio: z.string().optional() })),
    arestas: z.array(z.object({ de: z.string(), para: z.string(), rotulo: z.string(), acao: z.enum(["opcao", "continuar", "formulario"]) })),
  }),
  midias: z.array(Midia),
  checkoutsEncontrados: z.array(z.string()).default([]),
  avisos: z.array(z.string()).default([]),
});
export type Capturada = z.infer<typeof Capturada>;
export type TelaCapturada = z.infer<typeof Tela>;
export type MidiaCapturada = z.infer<typeof Midia>;
