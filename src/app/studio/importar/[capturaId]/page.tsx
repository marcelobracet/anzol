import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { quandoLabel } from "@/features/ofertas/apresentacao";
import { AtualizarSozinho } from "@/features/ofertas/components/atualizar-sozinho";
import { quizService } from "@/features/quiz/server";
import {
  avisoDoWorker,
  capturaPronta,
  contarMarcas,
  contarMidias,
  contarRamos,
  emAndamento,
  ehIdCaptura,
  limiteLabel,
  linhaAoVivo,
  linhasDoResultado,
  passoAtual,
  STATUS_LABEL,
  tempoDecorrido,
  tipoAoVivo,
} from "@/features/importacao/apresentacao";
import type { Captura } from "@/features/importacao/captura";
import { Aviso, BTN, BTN_PRI, Cabecalho, MarcaTag, Numero, PANEL, StatusCapturaPill } from "@/features/importacao/components/bits";
import { CancelarBotao } from "@/features/importacao/components/cancelar-botao";
import { DestinoForm, type QuizDestino } from "@/features/importacao/components/destino-form";
import { TelaPhone } from "@/features/importacao/components/tela-phone";
import { lerCaptura } from "@/features/importacao/copiar";
import type { CapturaLinha, TelaAoVivo } from "@/features/importacao/fila";
import { IDIOMA_PADRAO, enderecoCurto, LIMITES_PADRAO } from "@/features/importacao/link";
import { mapearCaptura, type ItemRelatorio } from "@/features/importacao/mapear";
import { capturaRepository, filaCapturas } from "@/features/importacao/server";
import { resumoSemPrint } from "@/features/importacao/telas";

export const instant = false;
export const metadata = { title: "Importar funil · Anzol Studio" };

export default async function CapturaPage({ params }: PageProps<"/studio/importar/[capturaId]">) {
  await requireStudioUser();
  const { capturaId } = await params;
  if (!ehIdCaptura(capturaId)) notFound();
  const fila = filaCapturas();
  const linha = await fila.buscar(capturaId);
  if (!linha) notFound();
  const agora = new Date();
  const titulo = linha.nomeInterno ?? enderecoCurto(linha.url);

  if (emAndamento(linha.status)) {
    return <AoVivo linha={linha} telas={await fila.telas(capturaId)} titulo={titulo} agora={agora} />;
  }
  if (!capturaPronta(linha.status)) return <Encerrada linha={linha} titulo={titulo} />;
  return <Pronta linha={linha} titulo={titulo} agora={agora} />;
}

// ---- 2. Capturando (ao vivo) ----

function AoVivo({ linha, telas, titulo, agora }: { linha: CapturaLinha; telas: TelaAoVivo[]; titulo: string; agora: Date }) {
  const aviso = avisoDoWorker(linha, agora);
  const naFila = linha.status === "na_fila";
  const ultimas = [...telas].reverse().slice(0, 4);
  return (
    <>
      <AtualizarSozinho ativo cadaMs={3000} />
      <Cabecalho atual={2} />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 grow basis-72">
            <h1 className="break-words font-heading text-2xl font-bold">{naFila ? "Na fila" : "Capturando"} {enderecoCurto(linha.url)}</h1>
            <p className="text-sm text-muted-foreground">Pode fechar esta página. A captura continua e a lista de importações mostra quando terminar.</p>
          </div>
          <StatusCapturaPill status={linha.status} rotulo={naFila ? "Na fila" : `● Em andamento · ${tempoDecorrido(linha.pegoEm ?? linha.criadoEm, agora)}`} />
          <CancelarBotao capturaId={linha.id} rotulo={naFila ? "Cancelar" : "Parar captura"} />
        </div>

        {aviso && <Aviso role="status"><strong>{aviso.tipo === "fila_parada" ? "Worker parado?" : "Sem sinal do worker."}</strong> {aviso.mensagem}</Aviso>}

        <section aria-label="Progresso" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero rotulo="Telas" valor={telas.length} dica={limiteLabel(linha.limites.maxTelas, LIMITES_PADRAO.maxTelas)} />
          <Numero rotulo="Mídias" valor={contarMidias(telas.map((t) => t.tela))} dica="imagens, GIFs e vídeos" />
          <Numero rotulo="Worker" valor={<span className="text-xl">{linha.worker ?? "—"}</span>} dica={naFila ? "aguardando alguém pegar" : `tentativa ${linha.tentativas}`} />
          <Numero rotulo="Idioma" valor={<span className="text-xl">{linha.idioma ?? IDIOMA_PADRAO}</span>} dica="de destino" />
        </section>

        <section className={PANEL} aria-label="Telas capturadas">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-heading text-lg font-bold">Telas capturadas</h2>
            <span className="text-xs text-muted-foreground">Aparecem aqui assim que são lidas</span>
          </div>
          {telas.length === 0 && !naFila && <p role="status" className="text-sm text-muted-foreground">Abrindo o link e lendo a primeira tela…</p>}
          {telas.length === 0 && naFila && <p role="status" className="text-sm text-muted-foreground">Esperando o worker pegar o pedido.</p>}
          <ol className="m-0 flex list-none flex-wrap gap-4 p-0">
            {telas.map((t) => <TelaPhone key={t.ordem} numero={t.ordem + 1} tela={t.tela} tipo={tipoAoVivo(t.tela)} printUrl={t.printUrl} capturaAndando href={`/importar/${linha.id}/telas/${t.ordem + 1}`} />)}
            {!naFila && (
              <li className="grid gap-1.5" aria-live="polite">
                <div className="flex h-[300px] w-[150px] items-center justify-center rounded-[22px] border border-dashed px-3 text-center text-xs text-muted-foreground">
                  Lendo a tela {telas.length + 1}…
                </div>
              </li>
            )}
          </ol>
        </section>

        {ultimas.length > 0 && (
          <section className={`${PANEL} gap-2`} aria-label="Agora">
            <h2 className="font-heading text-base font-bold">Agora</h2>
            <ol className="m-0 grid list-none gap-1.5 p-0 font-mono text-xs text-muted-foreground">
              {ultimas.map((t) => (
                <li key={t.ordem}>{linhaAoVivo(t.ordem + 1, tipoAoVivo(t.tela), t.tela.titulo, t.tela.midias.length)}</li>
              ))}
            </ol>
          </section>
        )}
        <p className="text-xs text-muted-foreground sr-only">{titulo}</p>
      </div>
    </>
  );
}

// ---- falhou / cancelada ----

function Encerrada({ linha, titulo }: { linha: CapturaLinha; titulo: string }) {
  const falhou = linha.status === "falhou";
  return (
    <>
      <Cabecalho atual={2} />
      <div className="mx-auto grid max-w-3xl gap-5 px-4 py-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 grow break-words font-heading text-2xl font-bold">{falhou ? "A captura falhou" : "Captura cancelada"}: {titulo}</h1>
          <StatusCapturaPill status={linha.status} />
        </div>
        {falhou ? (
          <Aviso tom="erro" role="alert">
            {linha.erro ?? "O worker não explicou o motivo."} Confira se o link abre no celular e se o quiz não pede login; depois tente de novo.
          </Aviso>
        ) : (
          <Aviso tom="info">A captura foi parada antes de terminar. Nada foi criado no Anzol.</Aviso>
        )}
        <div className="flex flex-wrap gap-3">
          <Link href={`/importar?url=${encodeURIComponent(linha.url)}`} className={BTN_PRI}>Capturar de novo</Link>
          <Link href="/importar" className={BTN}>Voltar</Link>
        </div>
      </div>
    </>
  );
}

// ---- 3. Resultado + destino · 4. Rascunho criado ----

async function Pronta({ linha, titulo, agora }: { linha: CapturaLinha; titulo: string; agora: Date }) {
  const lida = await lerCaptura(capturaRepository(), linha.id);
  if (!lida.success) {
    return (
      <>
        <Cabecalho atual={3} />
        <div className="mx-auto grid max-w-3xl gap-5 px-4 py-8 sm:px-8">
          <h1 className="font-heading text-2xl font-bold">Captura pronta: {titulo}</h1>
          <Aviso tom="erro" role="alert">{lida.error}</Aviso>
          <div><Link href={`/importar?url=${encodeURIComponent(linha.url)}`} className={BTN_PRI}>Capturar de novo</Link></div>
        </div>
      </>
    );
  }
  const captura: Captura = lida.data.dados;
  let relatorio: ItemRelatorio[] = [];
  let erroMapa: string | null = null;
  try {
    relatorio = mapearCaptura(captura).relatorio;
  } catch (e) {
    erroMapa = (e as Error).message;
  }
  const linhas = linhasDoResultado(captura, relatorio);
  const marcas = contarMarcas(relatorio);
  const ramos = contarRamos(relatorio);
  const avisos = captura.avisos.length ? captura.avisos : linha.avisos;
  const passo = passoAtual(linha);
  const telasGravadas = await filaCapturas().telas(linha.id).catch(() => []);
  const semPrint = resumoSemPrint(telasGravadas, false);

  let quizzes: QuizDestino[] = [];
  let erroQuizzes = false;
  try {
    quizzes = (await quizService().list()).filter((q) => q.status !== "archived").map((q) => ({ id: q.id, nome: q.name, locale: q.locale }));
  } catch (error) {
    console.error("[importar] não consegui listar os quizzes", String(error));
    erroQuizzes = true;
  }
  let quizCriado: { id: string; nome: string } | null = null;
  if (linha.quizId) {
    const q = await quizService().findById(linha.quizId).catch(() => null);
    if (q && q.status !== "archived") quizCriado = { id: q.id, nome: q.name };
  }
  const idioma = linha.idioma ?? IDIOMA_PADRAO;

  return (
    <>
      <Cabecalho atual={passo} />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 grow basis-72">
            <h1 className="break-words font-heading text-2xl font-bold">Captura pronta: {titulo}</h1>
            <p className="text-sm text-muted-foreground">
              Confira as telas e os avisos antes de criar o rascunho. Nada foi criado no Anzol ainda
              {linha.quizId ? ", a não ser o rascunho abaixo" : ""}. Capturada {quandoLabel(linha.criadoEm, agora).toLowerCase()}.
            </p>
          </div>
          <StatusCapturaPill status={linha.status} rotulo={STATUS_LABEL[linha.status]} />
          {telasGravadas.length > 0 && <Link href={`/importar/${linha.id}/telas/1`} className={BTN}>Ver as telas</Link>}
        </div>

        {semPrint.semPrint > 0 && (
          <Aviso tom="erro" role="alert">
            <strong>{semPrint.semPrint} {semPrint.semPrint === 1 ? "tela está" : "telas estão"} sem print.</strong> Abra a tela para ver o motivo; capturar de novo costuma resolver.
          </Aviso>
        )}

        {quizCriado && (
          <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" aria-label="Rascunho criado">
            <div className="min-w-0 grow basis-72">
              <h2 className="font-heading text-lg font-bold">Rascunho criado: {quizCriado.nome}</h2>
              <p className="text-sm">
                {relatorio.length} etapas. Ele só publica quando todas as marcações forem resolvidas
                {marcas.img + marcas.trocar + marcas.sem > 0 ? ` (${marcas.img + marcas.trocar + marcas.sem} pendentes)` : ""}.
              </p>
            </div>
            <Link href={`/quizzes/${quizCriado.id}`} className={BTN_PRI}>Abrir no editor</Link>
          </section>
        )}

        <section aria-label="Resumo" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero rotulo="Telas" valor={captura.telas.length} dica={linha.status === "parou_no_limite" ? "parou no limite" : "até o formulário"} />
          <Numero rotulo="Caminhos" valor={captura.grafo.arestas.length} dica={ramos ? `${ramos} ${ramos === 1 ? "ramificação" : "ramificações"}` : "sem ramificações"} />
          <Numero rotulo="Mídias" valor={captura.midias.length} dica="imagens, GIFs e vídeos" />
          <Numero rotulo="Avisos" valor={avisos.length} dica={avisos.length ? "leia abaixo" : "nenhum"} />
        </section>

        {avisos.length > 0 && (
          <section className="grid gap-2.5" aria-label="Avisos da captura">
            {avisos.slice(0, 12).map((a, i) => <Aviso key={i}>{a}</Aviso>)}
            {avisos.length > 12 && <p className="text-xs text-muted-foreground">e mais {avisos.length - 12} avisos.</p>}
          </section>
        )}
        {erroMapa && <Aviso tom="erro" role="alert">Não consegui montar a prévia das etapas: {erroMapa}</Aviso>}

        <section className={PANEL} aria-label="Como vai ficar no Anzol">
          <div className="grid gap-1">
            <h2 className="font-heading text-lg font-bold">Como vai ficar no Anzol</h2>
            <span className="text-xs text-muted-foreground">
              Ordem e opções iguais ao original. As marcações travam a publicação até serem trocadas:{" "}
              {marcas.img} [IMG], {marcas.trocar} [TROCAR], {marcas.sem} [SEM EQUIVALENTE].
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Telas capturadas e o que cada uma vira no Anzol</caption>
              <thead>
                <tr className="text-left text-xs font-medium text-muted-foreground">
                  <th scope="col" className="p-2 text-right">#</th>
                  <th scope="col" className="p-2">Tela do original</th>
                  <th scope="col" className="p-2">Vira no Anzol</th>
                  <th scope="col" className="p-2 text-right">Opções</th>
                  <th scope="col" className="p-2">Mídia</th>
                  <th scope="col" className="p-2">Marcações</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.telaId} className="border-t align-top">
                    <td className="p-2 text-right font-semibold tabular-nums text-muted-foreground">{l.numero}</td>
                    <td className="max-w-xs p-2">{l.titulo}</td>
                    <td className="p-2">
                      {l.tipoRotulo}
                      {l.ramo && <span className="block text-xs text-muted-foreground">só em parte dos caminhos</span>}
                    </td>
                    <td className="p-2 text-right tabular-nums">{l.opcoes ?? ""}</td>
                    <td className="p-2 text-muted-foreground">{l.midia}</td>
                    <td className="p-2"><span className="flex flex-wrap gap-1">{l.marcas.map((m) => <MarcaTag key={m.tipo} marca={m} />)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ramos > 0 && (
            <p className="text-xs text-muted-foreground">
              Ramificações: {ramos} {ramos === 1 ? "tela só aparece" : "telas só aparecem"} em parte dos caminhos. Em “Navegação” você escolhe manter essas telas ocultas e marcadas ou encaixar todas na ordem.
            </p>
          )}
        </section>

        {erroQuizzes && <Aviso tom="erro" role="alert">Não consegui listar os quizzes. Você ainda pode criar um quiz novo.</Aviso>}

        {!erroMapa && (
          <section className="grid gap-3" aria-label="Destino">
            <div>
              <h2 className="font-heading text-xl font-bold">Para onde vão as etapas?</h2>
              <p className="text-sm text-muted-foreground">
                Captura de {enderecoCurto(captura.origem)} · {captura.telas.length} telas · traduzidas para {idioma}
              </p>
            </div>
            <DestinoForm
              capturaId={linha.id}
              origem={enderecoCurto(captura.origem)}
              nomeSugerido={linha.nomeInterno ?? enderecoCurto(linha.url)}
              idiomaInicial={idioma}
              temRamos={ramos > 0}
              quizzes={quizzes}
              telas={linhas.map((l) => ({ id: l.telaId, numero: l.numero, titulo: l.titulo, tipo: l.tipoRotulo, marcas: l.marcas, fundida: l.fundida }))}
            />
          </section>
        )}
      </div>
    </>
  );
}
