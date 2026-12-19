import type { Viewport } from "next";
import { PreloadLayer, PreloadScript } from "@/features/runtime/components/preload-layer";
import { fontClassName } from "@/features/runtime/fonts";
import { mediaEnv } from "@/lib/env";
import { themeStyle } from "@/features/runtime/theme";
import { quizFromParams } from "./load";
import "../../../../globals.css";

// Snapshot vem do cache ('use cache' + tag); a página só bloqueia na primeira visita.
export const instant = false;

// Root params exigem ao menos um valor no build. "_shell" é host inválido: vira 404 sem tocar no banco;
// os domínios reais são renderizados sob demanda e ficam no cache.
export function generateStaticParams() {
  return [{ host: "_shell", ab: "b00", slug: [] }];
}

export async function generateViewport({ params }: LayoutProps<"/r/[host]/[ab]/[[...slug]]">): Promise<Viewport> {
  const quiz = await quizFromParams(params);
  return { themeColor: quiz.document.theme.colors.background };
}

// Root layout do runtime: idioma, fonte e tema vêm do quiz publicado.
export default async function RuntimeLayout({ children, params }: LayoutProps<"/r/[host]/[ab]/[[...slug]]">) {
  const quiz = await quizFromParams(params);
  const { theme } = quiz.document;

  return (
    <html lang={quiz.locale} className={`${fontClassName(theme.font)} antialiased`}>
      <body style={themeStyle(theme)} className="min-h-dvh bg-[var(--q-bg)] text-[var(--q-text)]">
        {/* Sem preload ligado, nada disto vai ao HTML. A camada vem antes do conteúdo; o script, no fim do body. */}
        <PreloadLayer preload={quiz.document.settings.preload} theme={theme} cloudName={mediaEnv().CLOUDINARY_CLOUD_NAME} />
        {children}
        <PreloadScript preload={quiz.document.settings.preload} />
      </body>
    </html>
  );
}
