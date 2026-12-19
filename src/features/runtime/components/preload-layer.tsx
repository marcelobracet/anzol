import type { Theme } from "@/features/quiz/document/schema";
import type { Preload } from "@/features/quiz/document/top";
import { imageUrl } from "@/features/media/cloudinary";

// Teto: a camada some em 1,2 s mesmo sem JavaScript e mesmo que uma imagem não carregue (só CSS).
export const PRELOAD_MAX_MS = 1200;

/**
 * Marca a camada como pronta quando as imagens prioritárias da primeira tela terminam (com sucesso ou erro).
 * Muda só um atributo: o elemento fica, para não quebrar a hidratação. Vídeo não é esperado.
 */
export const PRELOAD_SCRIPT = `(function(){var l=document.getElementById("q-preload");if(!l)return;var d=function(){l.setAttribute("data-ready","1")};var imgs=[].slice.call(document.querySelectorAll('main img[fetchpriority="high"],img[fetchpriority="high"]'));var left=imgs.filter(function(i){return!i.complete}).length;if(!left)return d();imgs.forEach(function(i){if(i.complete)return;var f=function(){if(--left<=0)d()};i.addEventListener("load",f,{once:true});i.addEventListener("error",f,{once:true})})})();`;

/**
 * Camada por cima da página, que já veio pronta do servidor: o HTML da primeira etapa está na mesma resposta
 * e nunca espera por ela. Aparece só na abertura; enquanto visível, recebe o toque (ninguém responde sem ver).
 */
export function PreloadLayer({ preload, theme, cloudName }: { preload: Preload | undefined; theme: Theme; cloudName?: string }) {
  if (!preload?.enabled) return null;
  const logo = preload.logo ?? theme.logo;
  const src = logo && cloudName ? imageUrl(cloudName, logo.publicId, 240) : undefined;
  return (
    <>
      <div
        id="q-preload"
        data-ready="0"
        aria-hidden
        className="q-preload fixed inset-0 z-50 flex flex-col items-center justify-center gap-3"
        style={{ background: preload.background ?? "var(--q-bg)" }}
      >
        {src && (
          // eslint-disable-next-line @next/next/no-img-element -- camada só de HTML e CSS, antes do React
          <img src={src} alt="" width={120} className={`h-auto w-[120px] ${preload.animation === "pulse" ? "q-anim-pulse" : preload.animation === "spin" ? "q-anim-spin" : ""}`} />
        )}
        {preload.name && <span className="text-sm font-semibold opacity-80">{preload.name}</span>}
      </div>
    </>
  );
}

// Vai no fim do body, depois do conteúdo: aí as imagens da primeira tela já estão no DOM.
export function PreloadScript({ preload }: { preload: Preload | undefined }) {
  if (!preload?.enabled) return null;
  return <script dangerouslySetInnerHTML={{ __html: PRELOAD_SCRIPT }} />;
}
