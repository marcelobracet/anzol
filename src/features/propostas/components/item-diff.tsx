import type { ReactNode } from "react";
import { camposDoItem, ehCor, marcacoesDoTexto, ordemLegivel, resumoDaUnidade, type CampoDiff, type Parte } from "../apresentacao";
import type { PropostaItem } from "../types";

// Antes e depois lado a lado: remoção em vermelho, inserção em verde. Só apresentação, sem estado.

const LADO_ANTES = "rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-900/60 dark:bg-red-950/30";
const LADO_DEPOIS = "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30";
const OVERLINE = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
const DEL = "text-red-700 line-through decoration-red-700/60 dark:text-red-300";
const INS = "font-semibold text-emerald-700 dark:text-emerald-300";

function Partes({ partes, lado }: { partes: Parte[]; lado: "antes" | "depois" }) {
  return (
    <>
      {partes.map((p, i) =>
        p.tipo === "del" ? (
          <del key={i} className={DEL}>
            {p.texto}
          </del>
        ) : p.tipo === "ins" ? (
          <ins key={i} className={`${INS} no-underline`}>
            {p.texto}
          </ins>
        ) : (
          <span key={i}>{p.texto}</span>
        ),
      )}
      {partes.length === 0 && <span className="text-muted-foreground">{lado === "antes" ? "(vazio)" : "(apagado)"}</span>}
    </>
  );
}

function Valor({ texto, lado, partes }: { texto: string | null; lado: "antes" | "depois"; partes?: Parte[] }) {
  if (partes) return <Partes partes={partes} lado={lado} />;
  if (texto === null) return <span className="text-muted-foreground">{lado === "antes" ? "(não existia)" : "(removido)"}</span>;
  if (ehCor(texto)) {
    return (
      <span className="inline-flex items-center gap-2">
        <span className="size-5 shrink-0 rounded-md border" style={{ background: texto }} aria-hidden="true" />
        <span className="font-mono text-xs">{texto}</span>
      </span>
    );
  }
  return lado === "antes" ? <del className={DEL}>{texto}</del> : <ins className={`${INS} no-underline`}>{texto}</ins>;
}

function Campo({ campo }: { campo: CampoDiff }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{campo.rotulo}</span>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={LADO_ANTES}>
          <span className={OVERLINE}>Antes</span>
          <p className="mt-1 break-words text-sm">
            <Valor texto={campo.antes} lado="antes" partes={campo.partes?.antes} />
          </p>
        </div>
        <div className={LADO_DEPOIS}>
          <span className={OVERLINE}>Depois</span>
          <p className="mt-1 break-words text-sm">
            <Valor texto={campo.depois} lado="depois" partes={campo.partes?.depois} />
          </p>
        </div>
      </div>
    </div>
  );
}

const TAG: Record<string, string> = {
  img: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  trocar: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  sem: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

/** Etiquetas do playbook ([IMG], [TROCAR]...) que moram no nome da etapa. */
export function Marcacoes({ texto }: { texto: string }) {
  const marcas = marcacoesDoTexto(texto);
  if (marcas.length === 0) return null;
  return (
    <>
      {marcas.map((m, i) => (
        <span key={i} className={`rounded-md px-1.5 py-px font-mono text-[11px] font-semibold ${TAG[m.tipo]}`}>
          {m.texto.length > 18 ? `${m.texto.slice(0, 17)}…]` : m.texto}
        </span>
      ))}
    </>
  );
}

function Unidade({ valor, lado }: { valor: unknown; lado: "antes" | "depois" }) {
  const linhas = resumoDaUnidade(valor);
  const nome = typeof (valor as { name?: unknown } | null)?.name === "string" ? (valor as { name: string }).name : "";
  return (
    <div className={lado === "antes" ? LADO_ANTES : LADO_DEPOIS}>
      <span className={OVERLINE}>{lado === "antes" ? "Sai" : "Entra"}</span>
      <ul className="mt-1 grid gap-0.5 text-sm">
        {linhas.map((l) => (
          <li key={l.rotulo} className="break-words">
            <span className="text-muted-foreground">{l.rotulo}: </span>
            {lado === "antes" ? <del className={DEL}>{l.texto}</del> : <ins className={`${INS} no-underline`}>{l.texto}</ins>}
          </li>
        ))}
        {linhas.length === 0 && <li className="text-muted-foreground">Sem campos de texto para mostrar.</li>}
      </ul>
      {nome && (
        <span className="mt-1.5 flex flex-wrap gap-1">
          <Marcacoes texto={nome} />
        </span>
      )}
    </div>
  );
}

/** Corpo de um item da proposta (ou de uma entrada do histórico): muda conforme a ação e o tipo. */
export function ItemDiff({ item, nomes }: { item: PropostaItem; nomes: Record<string, string> }): ReactNode {
  if (item.tipo === "ordem") {
    const o = ordemLegivel(item, nomes);
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={LADO_ANTES}>
          <span className={OVERLINE}>Antes</span>
          <ol className="mt-1 grid list-decimal gap-0.5 pl-5 text-sm">
            {o.antes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ol>
        </div>
        <div className={LADO_DEPOIS}>
          <span className={OVERLINE}>Depois</span>
          <ol className="mt-1 grid list-decimal gap-0.5 pl-5 text-sm">
            {o.depois.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ol>
        </div>
      </div>
    );
  }
  if (item.acao === "adicionar") return <Unidade valor={item.depois} lado="depois" />;
  if (item.acao === "remover") return <Unidade valor={item.antes} lado="antes" />;
  const campos = camposDoItem(item);
  if (campos.length === 0) return <p className="text-sm text-muted-foreground">Mudança interna sem campo de texto para mostrar.</p>;
  return (
    <div className="grid gap-3">
      {campos.map((c) => (
        <Campo key={c.chave} campo={c} />
      ))}
    </div>
  );
}
