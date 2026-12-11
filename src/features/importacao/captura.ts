import { z } from "zod";

// Formato do captura.json gerado por tools/captura (src/esquema.ts, versao 1).
// O pacote da captura fica fora do build do app, então o esquema é repetido aqui:
// se a versão da captura mudar, este arquivo muda junto.

const Midia = z.object({
  url: z.string(),
  tipo: z.enum(["imagem", "gif", "video", "lottie", "fonte"]),
  largura: z.number().nullable(),
  altura: z.number().nullable(),
  arquivo: z.string().nullable(),
  bytes: z.number().nullable(),
  telas: z.array(z.string()),
});

const Tela = z.object({
  id: z.string(),
  url: z.string(),
  titulo: z.string(),
  textos: z.array(z.string()),
  clicaveis: z.array(
    z.object({ rotulo: z.string(), tag: z.string(), destino: z.enum(["interno", "checkout", "externo", "nenhum"]) }),
  ),
  campos: z.array(
    z.object({ tag: z.string(), tipo: z.string(), nome: z.string(), placeholder: z.string(), obrigatorio: z.boolean() }),
  ),
  midias: z.array(z.string()),
  animacoes: z.array(
    z.object({
      elemento: z.string(),
      tipo: z.enum(["css-animation", "css-transition"]),
      nome: z.string().nullable(),
      duracaoMs: z.number(),
    }),
  ),
  cores: z.array(z.string()),
  fontes: z.array(z.string()),
  print: z.string().nullable(),
});

const Aresta = z.object({
  de: z.string(),
  para: z.string(),
  rotulo: z.string(),
  acao: z.enum(["opcao", "continuar", "formulario"]),
});

export const Captura = z.object({
  versao: z.literal(1),
  origem: z.string(),
  idioma: z.object({ detectado: z.string(), metodo: z.string() }),
  telas: z.array(Tela),
  grafo: z.object({
    inicio: z.string().nullable(),
    nos: z.array(z.object({ id: z.string(), tipo: z.enum(["tela", "checkout"]), dominio: z.string().optional() })),
    arestas: z.array(Aresta),
  }),
  midias: z.array(Midia),
  fontes: z.array(z.object({ familia: z.string(), usos: z.number() })),
  cores: z.array(z.object({ valor: z.string(), usos: z.number() })),
  avisos: z.array(z.string()),
});

export type Captura = z.infer<typeof Captura>;
export type Tela = z.infer<typeof Tela>;
export type Aresta = z.infer<typeof Aresta>;
