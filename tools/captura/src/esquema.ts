import { z } from "zod";

export const TipoMidia = z.enum(["imagem", "gif", "video", "lottie", "fonte"]);

export const Midia = z.object({
  url: z.string(),
  tipo: TipoMidia,
  largura: z.number().nullable(), // tamanho exibido na tela, em px
  altura: z.number().nullable(),
  arquivo: z.string().nullable(), // caminho relativo em arquivos/, nome pelo hash
  bytes: z.number().nullable(),
  telas: z.array(z.string()),
});

export const Animacao = z.object({
  elemento: z.string(),
  tipo: z.enum(["css-animation", "css-transition"]),
  nome: z.string().nullable(),
  duracaoMs: z.number(),
});

export const Tela = z.object({
  id: z.string(), // assinatura de conteúdo
  url: z.string(),
  titulo: z.string(),
  textos: z.array(z.string()), // visíveis, em ordem
  clicaveis: z.array(z.object({ rotulo: z.string(), tag: z.string(), destino: z.enum(["interno", "checkout", "externo", "nenhum"]) })),
  campos: z.array(z.object({ tag: z.string(), tipo: z.string(), nome: z.string(), placeholder: z.string(), obrigatorio: z.boolean() })),
  midias: z.array(z.string()), // URLs, detalhes em `midias`
  animacoes: z.array(Animacao),
  cores: z.array(z.string()),
  fontes: z.array(z.string()),
  print: z.string().nullable(),
});

export const No = z.object({
  id: z.string(),
  tipo: z.enum(["tela", "checkout"]),
  dominio: z.string().optional(), // só para checkout: nunca o caminho nem parâmetros
});

export const Aresta = z.object({
  de: z.string(),
  para: z.string(),
  rotulo: z.string(),
  acao: z.enum(["opcao", "continuar", "formulario"]),
});

export const Captura = z.object({
  versao: z.literal(1),
  origem: z.string(),
  capturadoEm: z.string(),
  idioma: z.object({ detectado: z.string(), metodo: z.enum(["html-lang", "heuristica", "desconhecido"]) }),
  viewport: z.object({ largura: z.number(), altura: z.number() }),
  limites: z.object({ maxTelas: z.number(), maxCaminhos: z.number(), maxArquivoMb: z.number() }),
  fonte: z
    .object({
      tipo: z.enum(["json-da-rede", "next-data"]),
      url: z.string(),
      arquivo: z.string(),
      etapas: z.number(),
      principal: z.literal(true),
    })
    .nullable(),
  telas: z.array(Tela),
  grafo: z.object({ inicio: z.string().nullable(), nos: z.array(No), arestas: z.array(Aresta) }),
  midias: z.array(Midia),
  fontes: z.array(z.object({ familia: z.string(), usos: z.number() })),
  cores: z.array(z.object({ valor: z.string(), usos: z.number() })),
  checkoutsEncontrados: z.array(z.string()), // só domínios
  avisos: z.array(z.string()),
});
export type Captura = z.infer<typeof Captura>;
export type Tela = z.infer<typeof Tela>;
export type Midia = z.infer<typeof Midia>;
