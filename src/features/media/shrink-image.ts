// Imagens que sobem direto ao R2 (sem passar pelo Cloudinary) chegavam do jeito que saíram do celular
// ou do Canva: vários MB para uma foto que aparece com 48 px. Aqui elas são reduzidas no navegador antes
// do envio. Redesenhar no canvas também descarta o EXIF (inclusive a localização da foto).
export const AVATAR_MAX_SIDE = 256; // avatar redondo do áudio: exibido com 48 px, 256 cobre telas 3x com folga
export const CONTENT_MAX_SIDE = 1600;
const QUALITY = 0.82;

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export const maxSideFor = (round: boolean) => (round ? AVATAR_MAX_SIDE : CONTENT_MAX_SIDE);

/** WebP reduzido; se o navegador não conseguir, devolve o arquivo original (o servidor ainda valida). */
export async function shrinkImage(file: File, maxSide: number): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file); // respeita a orientação do EXIF
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
    // Safari antigo devolve PNG quando não sabe gerar WebP: nesse caso fica o que for menor.
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + (blob.type === "image/webp" ? ".webp" : ".png"), { type: blob.type });
  } catch {
    return file;
  }
}
