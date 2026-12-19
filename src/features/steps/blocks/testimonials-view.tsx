import { MediaView } from "@/features/media/components/media-view";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import type { Block } from "./schema";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type TestimonialsBlock = Extract<Block, { type: "testimonials" }>;

// Fotos de depoimento, como a etapa Prova social. Sem foto, não aparece.
export function TestimonialsView({ block, ctx, cloudName, look }: { block: TestimonialsBlock; ctx: InterpolationContext; cloudName?: string; look?: BlockStyle }) {
  if (!block.items.length) return null;
  const carousel = block.layout === "carousel";
  return (
    <ul
      className={`${carousel ? "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]" : "grid gap-4"} ${animationClass(look)}`}
      style={blockStyleCss(look)}
    >
      {block.items.map((item) => (
        <li key={item.id} className={carousel ? "w-[80%] shrink-0 snap-center" : ""}>
          <MediaView media={item.image} cloudName={cloudName} sizes={carousel ? "80vw" : "100vw"} />
          {item.caption && <p className="mt-2 text-sm opacity-80">{interpolate(item.caption, ctx)}</p>}
        </li>
      ))}
    </ul>
  );
}
