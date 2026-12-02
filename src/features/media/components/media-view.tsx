"use client";

import Image, { type ImageLoader } from "next/image";
import type React from "react";
import { z } from "zod";
import type { Media } from "@/features/steps/shared/primitives";
import { animatedUrl, imageUrl } from "../cloudinary";

type MediaValue = z.infer<typeof Media>;
type Props = { media: MediaValue; cloudName?: string; priority?: boolean; sizes?: string };

const MAX_WIDTH = 960;

export function MediaView({ media, cloudName, priority = false, sizes = "(max-width: 480px) 100vw, 448px" }: Props) {
  if (!cloudName) return null;
  const loader: ImageLoader = ({ src, width }) => imageUrl(cloudName, src, width);

  if (media.kind === "video") {
    // Player HLS chega com o step VSL; aqui só o poster.
    return media.poster ? <MediaView media={media.poster} cloudName={cloudName} priority={priority} sizes={sizes} /> : null;
  }

  // Tamanho e recorte escolhidos no Studio (padrão: largura total, cantos do tema).
  const circle = media.shape === "circle";
  const shape = circle ? "aspect-square w-full rounded-full object-cover" : "h-auto w-full rounded-[var(--q-radius)]";
  const sized = (node: React.ReactNode) =>
    media.displayWidth && media.displayWidth < 100 ? (
      <div className="mx-auto" style={{ width: `${media.displayWidth}%` }}>
        {node}
      </div>
    ) : (
      node
    );

  if (media.kind === "animated") {
    return sized(
      <video
        className={shape}
        src={animatedUrl(cloudName, media.publicId, Math.min(media.width, MAX_WIDTH))}
        width={media.width}
        height={media.height}
        autoPlay
        muted
        loop
        playsInline
        aria-label={media.alt || undefined}
      />,
    );
  }

  return sized(
    <Image
      loader={loader}
      src={media.publicId}
      width={media.width}
      height={media.height}
      alt={media.alt}
      sizes={sizes}
      priority={priority}
      className={shape}
    />,
  );
}
