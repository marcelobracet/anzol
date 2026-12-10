import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

/** Onde prints, mídias e o captura.json ficam depois da captura. O R2 entra como outra implementação. */
export interface Armazenamento {
  /** Guarda o arquivo local sob `chave` (ex.: `<capturaId>/prints/001-x.png`) e devolve onde ficou. */
  guardar(chave: string, arquivoLocal: string): Promise<string>;
}

/** Copia para uma pasta local e devolve o caminho absoluto. */
export class ArmazenamentoLocal implements Armazenamento {
  constructor(private raiz: string) {}
  async guardar(chave: string, arquivoLocal: string): Promise<string> {
    const destino = resolve(join(this.raiz, chave));
    if (!destino.startsWith(resolve(this.raiz) + sep)) throw new Error(`chave fora da pasta de armazenamento: ${chave}`);
    await mkdir(dirname(destino), { recursive: true });
    await copyFile(arquivoLocal, destino);
    return destino;
  }
}
