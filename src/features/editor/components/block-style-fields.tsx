"use client";

import { useState } from "react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight } from "lucide-react";
import type { Block } from "@/features/steps/blocks/schema";
import {
  BLOCK_FONTS,
  DEFAULT_FIXED_WIDTH,
  FADE_EDGES,
  IMAGE_ALIGNS,
  IMAGE_ASPECTS,
  MAX_VARIANTS,
  PRESET_STYLE,
  TEXT_ALIGNS,
  TEXT_PRESETS,
  TEXT_SIZE,
  TEXT_WEIGHTS,
  isFixed,
  type ImageEffects,
  type MediaVariant,
  type TextPreset,
  type TextStyle,
  type TextVariant,
} from "@/features/steps/blocks/style";
import { CheckboxField, NumberField, Section, SegmentedField, SelectField, TextField } from "./fields";
import { MediaField } from "./media-field";

// Pergunta de onde sai a resposta: etapa Pergunta ou etapa de blocos com Opções.
type QuestionStep = { id: string; name: string; options: { id: string; label: string }[] };
type MediaBlock = Extract<Block, { type: "media" }>;

const PRESET_LABELS: Record<TextPreset, string> = { titulo: "Título grande", subtitulo: "Subtítulo", corpo: "Corpo", legenda: "Legenda" };
const FONT_LABELS: Record<(typeof BLOCK_FONTS)[number], string> = { tema: "Do tema", inter: "Inter", manrope: "Manrope", poppins: "Poppins", "dm-sans": "DM Sans", lora: "Lora" };
const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify } as const;
const ALIGN_LABELS = { left: "Esquerda", center: "Centro", right: "Direita", justify: "Justificado" } as const;

// Remove chaves vazias para o documento não carregar estilo à toa.
const clean = (style: TextStyle): TextStyle | undefined => {
  const entries = Object.entries(style).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as TextStyle) : undefined;
};

export function TextStyleFields({ style, onChange }: { style: TextStyle | undefined; onChange: (style: TextStyle | undefined) => void }) {
  const s = style ?? {};
  const set = (patch: Partial<TextStyle>) => onChange(clean({ ...s, ...patch }));
  const base = s.preset ? PRESET_STYLE[s.preset] : undefined;
  const ownColor = s.color && s.color !== "tema" ? s.color : undefined;
  return (
    <Section title="Estilo do texto">
      <div className="grid gap-1 text-sm">
        <span className="font-medium">Estilo pronto</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Estilo pronto">
          {TEXT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              role="radio"
              aria-checked={s.preset === preset}
              // O estilo pronto traz tamanho, peso e entrelinha; os ajustes manuais passam a valer por cima dele.
              onClick={() => set({ preset: s.preset === preset ? undefined : preset, size: undefined, weight: undefined, lineHeight: undefined })}
              className={`rounded-md border px-2.5 py-1 text-xs ${s.preset === preset ? "bg-foreground text-background" : "hover:bg-muted"}`}
            >
              {PRESET_LABELS[preset]}
            </button>
          ))}
        </div>
      </div>
      <SelectField label="Fonte" value={s.font ?? "tema"} options={BLOCK_FONTS.map((f) => ({ value: f, label: FONT_LABELS[f] }))} onChange={(font) => set({ font: font === "tema" ? undefined : font })} />
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="Tamanho (px)" value={s.size ?? base?.size} min={TEXT_SIZE.min} max={TEXT_SIZE.max} onChange={(size) => set({ size: size === undefined ? undefined : Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Math.round(size))) })} />
        <SelectField
          label="Peso"
          value={String(s.weight ?? base?.weight ?? 400)}
          options={TEXT_WEIGHTS.map((w) => ({ value: String(w), label: String(w) }))}
          onChange={(w) => set({ weight: Number(w) })}
        />
        <NumberField label="Entrelinha" value={s.lineHeight ?? base?.lineHeight} min={1} max={2.4} step={0.05} onChange={(lineHeight) => set({ lineHeight: lineHeight === undefined ? undefined : Math.min(2.4, Math.max(1, lineHeight)) })} />
      </div>
      <div className="grid gap-1 text-sm">
        <span className="font-medium">Cor</span>
        <div className="flex items-center gap-2">
          <CheckboxField label="Do tema" checked={!ownColor} onChange={(on) => set({ color: on ? undefined : "#111827" })} />
          {ownColor && <input type="color" aria-label="Cor do texto" value={ownColor} onChange={(e) => set({ color: e.target.value })} className="size-7 rounded border" />}
        </div>
      </div>
      <div className="grid gap-1 text-sm">
        <span className="font-medium">Alinhamento</span>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Alinhamento">
          {TEXT_ALIGNS.map((align) => {
            const Icon = ALIGN_ICONS[align];
            return (
              <button
                key={align}
                type="button"
                role="radio"
                aria-checked={s.align === align}
                aria-label={ALIGN_LABELS[align]}
                title={ALIGN_LABELS[align]}
                onClick={() => set({ align: s.align === align ? undefined : align })}
                className={`flex size-8 items-center justify-center rounded-md border ${s.align === align ? "bg-foreground text-background" : "hover:bg-muted"}`}
              >
                <Icon className="size-4" aria-hidden />
              </button>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

const FADE_LABELS: Record<(typeof FADE_EDGES)[number], string> = {
  bottom: "Embaixo",
  top: "Em cima",
  left: "À esquerda",
  right: "À direita",
  vertical: "Em cima e embaixo",
  horizontal: "Nas laterais",
};

const ASPECT_LABELS = { original: "Original", "1:1": "1:1", "4:5": "4:5", "16:9": "16:9" } as const;

export function ImageStyleFields({ block, onChange }: { block: MediaBlock; onChange: (block: MediaBlock) => void }) {
  const fixed = isFixed(block.position) ? block.position : undefined;
  const crop = block.crop ?? { x: 50, y: 50, zoom: 1 };
  const setCrop = (patch: Partial<typeof crop>) => {
    const next = { ...crop, ...patch };
    onChange({ ...block, crop: next.x === 50 && next.y === 50 && next.zoom === 1 ? undefined : next });
  };
  const setFixed = (patch: Partial<NonNullable<typeof fixed>>) => fixed && onChange({ ...block, position: { ...fixed, ...patch } });
  // Efeitos: campo vazio sai do documento; sem nenhum, a imagem volta ao caminho de antes.
  const fx: ImageEffects = block.effects ?? {};
  const setFx = (patch: Partial<ImageEffects>) => {
    const next = Object.fromEntries(Object.entries({ ...fx, ...patch }).filter(([, v]) => v !== undefined)) as ImageEffects;
    onChange({ ...block, effects: Object.keys(next).length ? next : undefined });
  };
  const pct = (label: string, value: number, min: number, max: number, onValue: (n: number) => void, unit = "%") => (
    <label className="grid gap-1 text-sm">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onValue(Number(e.target.value))} className="accent-primary" />
    </label>
  );
  return (
    <Section title="Estilo da imagem">
      <SegmentedField label="Proporção" value={block.aspect ?? "original"} options={IMAGE_ASPECTS.map((a) => ({ value: a, label: ASPECT_LABELS[a] }))} onChange={(aspect) => onChange({ ...block, aspect: aspect === "original" ? undefined : aspect })} />
      <SegmentedField
        label="Alinhamento"
        value={block.align ?? "center"}
        options={IMAGE_ALIGNS.map((a) => ({ value: a, label: { left: "Esquerda", center: "Centro", right: "Direita" }[a] }))}
        onChange={(align) => onChange({ ...block, align: align === "center" ? undefined : align })}
      />
      {pct("Cantos arredondados", block.radius ?? 0, 0, 64, (radius) => onChange({ ...block, radius: radius === 0 && !block.radius ? undefined : radius }), "px")}
      <div className="grid gap-1.5 text-sm">
        <CheckboxField label="Borda" checked={Boolean(block.border)} onChange={(on) => onChange({ ...block, border: on ? { width: 2, color: "tema" } : undefined })} />
        {block.border && (
          <div className="flex items-center gap-3">
            <div className="grow">{pct("Espessura", block.border.width, 1, 8, (width) => onChange({ ...block, border: { ...block.border!, width } }), "px")}</div>
            <input
              type="color"
              aria-label="Cor da borda"
              value={block.border.color === "tema" ? "#111827" : block.border.color}
              onChange={(e) => onChange({ ...block, border: { ...block.border!, color: e.target.value } })}
              className="size-7 rounded border"
            />
          </div>
        )}
      </div>
      <details className="rounded-md border p-2" open={Boolean(block.effects)}>
        <summary className="cursor-pointer text-sm font-medium">Efeitos (esmaecer, cor, brilho)</summary>
        <div className="mt-2 grid gap-2.5">
          <SelectField
            label="Esmaecer para o fundo"
            value={fx.fade?.edge ?? "none"}
            options={[{ value: "none", label: "Sem esmaecer" }, ...FADE_EDGES.map((edge) => ({ value: edge, label: FADE_LABELS[edge] }))]}
            onChange={(edge) => setFx({ fade: edge === "none" ? undefined : { edge, size: fx.fade?.size ?? 30 } })}
          />
          {fx.fade && pct("Quanto esmaece", fx.fade.size, 5, 90, (size) => setFx({ fade: { ...fx.fade!, size } }))}
          {pct("Opacidade", fx.opacity ?? 100, 10, 100, (opacity) => setFx({ opacity: opacity === 100 ? undefined : opacity }))}
          {pct("Brilho", fx.brightness ?? 100, 30, 200, (brightness) => setFx({ brightness: brightness === 100 ? undefined : brightness }))}
          {pct("Contraste", fx.contrast ?? 100, 30, 200, (contrast) => setFx({ contrast: contrast === 100 ? undefined : contrast }))}
          {pct("Saturação", fx.saturate ?? 100, 0, 200, (saturate) => setFx({ saturate: saturate === 100 ? undefined : saturate }))}
          {pct("Desfoque", fx.blur ?? 0, 0, 12, (blur) => setFx({ blur: blur || undefined }), "px")}
          <CheckboxField label="Preto e branco" checked={Boolean(fx.grayscale)} onChange={(grayscale) => setFx({ grayscale: grayscale || undefined })} />
          <div className="grid gap-1.5 text-sm">
            <CheckboxField label="Cor por cima" checked={Boolean(fx.tint)} onChange={(on) => setFx({ tint: on ? { color: "#000000", opacity: 30 } : undefined })} />
            {fx.tint && (
              <div className="flex items-center gap-3">
                <div className="grow">{pct("Intensidade", fx.tint.opacity, 5, 90, (opacity) => setFx({ tint: { ...fx.tint!, opacity } }))}</div>
                <input type="color" aria-label="Cor por cima" value={fx.tint.color} onChange={(e) => setFx({ tint: { ...fx.tint!, color: e.target.value.toUpperCase() } })} className="size-7 rounded border" />
              </div>
            )}
          </div>
          {Boolean(block.effects) && (
            <button type="button" className="justify-self-start rounded-md border px-2.5 py-1 text-xs hover:bg-muted" onClick={() => onChange({ ...block, effects: undefined })}>
              Tirar os efeitos
            </button>
          )}
        </div>
      </details>
      <details className="rounded-md border p-2" open={Boolean(block.crop)}>
        <summary className="cursor-pointer text-sm font-medium">Recortar (enquadramento e zoom)</summary>
        <div className="mt-2 grid gap-2">
          {pct("Horizontal", crop.x, 0, 100, (x) => setCrop({ x }))}
          {pct("Vertical", crop.y, 0, 100, (y) => setCrop({ y }))}
          {pct("Zoom", Math.round(crop.zoom * 100), 100, 300, (z) => setCrop({ zoom: z / 100 }))}
          <p className="text-xs text-muted-foreground">O enquadramento aparece quando a proporção não é a original ou o zoom passa de 100%.</p>
        </div>
      </details>
      <SegmentedField
        label="Posição"
        value={fixed ? "fixa" : "fluxo"}
        options={[
          { value: "fluxo", label: "No fluxo" },
          { value: "fixa", label: "Fixa na tela" },
        ]}
        onChange={(mode) => {
          if (mode === "fluxo") return onChange({ ...block, position: undefined });
          const media = block.media;
          const sized = media && "displayWidth" in media && !media.displayWidth ? { ...media, displayWidth: DEFAULT_FIXED_WIDTH } : media;
          onChange({ ...block, media: sized, position: { mode: "fixa", x: 10, y: 10, rotate: 0, z: 1, sticky: false } });
        }}
      />
      {fixed && (
        <div className="grid gap-2 rounded-md border p-2">
          <p className="text-xs text-muted-foreground">Arraste na prévia para mover. Setas movem 1 px, Shift move 10 px. Cantos redimensionam.</p>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="X (%)" value={fixed.x} min={-50} max={150} step={0.5} onChange={(x) => setFixed({ x: Math.min(150, Math.max(-50, x ?? 0)) })} />
            <NumberField label="Y (%)" value={fixed.y} min={-50} max={150} step={0.5} onChange={(y) => setFixed({ y: Math.min(150, Math.max(-50, y ?? 0)) })} />
            <NumberField label="Rotação (°)" value={fixed.rotate} min={-180} max={180} onChange={(rotate) => setFixed({ rotate: Math.min(180, Math.max(-180, rotate ?? 0)) })} />
            <NumberField label="Camada (z)" value={fixed.z} min={0} max={50} onChange={(z) => setFixed({ z: Math.min(50, Math.max(0, Math.round(z ?? 0))) })} />
          </div>
          <CheckboxField label="Acompanha a rolagem (gruda na tela)" checked={fixed.sticky} onChange={(sticky) => setFixed({ sticky })} />
        </div>
      )}
    </Section>
  );
}

function QuestionPicker({ questions, value, onChange }: { questions: QuestionStep[]; value: string | undefined; onChange: (id: string | undefined) => void }) {
  return (
    <SelectField
      label="Muda conforme a pergunta"
      value={value ?? ""}
      options={[{ value: "", label: "Não muda (igual para todos)" }, ...questions.map((q) => ({ value: q.id, label: q.name }))]}
      onChange={(id) => onChange(id || undefined)}
    />
  );
}

// Uma imagem por resposta; a imagem principal do bloco vale para quem não respondeu ou escolheu outra opção.
export function MediaVariantsFields({ block, onChange, questions, cloudName }: { block: MediaBlock; onChange: (block: MediaBlock) => void; questions: QuestionStep[]; cloudName?: string }) {
  const variants = block.variants ?? [];
  const [pending, setPending] = useState<string>();
  const questionId = variants[0]?.stepId ?? pending;
  const question = questions.find((q) => q.id === questionId);
  const set = (next: MediaVariant[]) => onChange({ ...block, variants: next.length ? next : undefined });
  return (
    <Section title="Imagem dinâmica">
      <QuestionPicker
        questions={questions}
        value={questionId}
        onChange={(id) => {
          if (id !== questionId) set([]); // outra pergunta: as variações da anterior não valem mais
          setPending(id);
        }}
      />
      {question && <p className="text-xs text-muted-foreground">A imagem principal do bloco vale para quem não respondeu ou escolheu uma opção sem imagem.</p>}
      {question?.options.slice(0, MAX_VARIANTS).map((option) => {
        const v = variants.find((x) => x.optionId === option.id);
        return (
          <fieldset key={option.id} className="grid gap-1 rounded-md border p-2">
            <legend className="px-1 text-xs font-semibold">Quem respondeu “{option.label}”</legend>
            <MediaField
              label="Imagem"
              value={v?.media}
              cloudName={cloudName}
              sizing={false}
              onChange={(media) => {
                const rest = variants.filter((x) => x.optionId !== option.id);
                set(media ? [...rest, { stepId: question.id, optionId: option.id, media }] : rest);
              }}
            />
          </fieldset>
        );
      })}
    </Section>
  );
}

// Texto simples por resposta (título e parágrafo).
export function TextVariantsFields({
  variants,
  onChange,
  questions,
  noun,
}: {
  variants: TextVariant[] | undefined;
  onChange: (variants: TextVariant[] | undefined) => void;
  questions: QuestionStep[];
  noun: string;
}) {
  const list = variants ?? [];
  const [pending, setPending] = useState<string>();
  const questionId = list[0]?.stepId ?? pending;
  const question = questions.find((q) => q.id === questionId);
  const set = (next: TextVariant[]) => onChange(next.length ? next : undefined);
  return (
    <Section title={`${noun} dinâmico`}>
      <QuestionPicker
        questions={questions}
        value={questionId}
        onChange={(id) => {
          if (id !== questionId) set([]);
          setPending(id);
        }}
      />
      {question?.options.map((option) => {
        const v = list.find((x) => x.optionId === option.id);
        return (
          <TextField
            key={option.id}
            label={`Quem respondeu “${option.label}”`}
            multiline
            maxLength={5000}
            placeholder="Vazio: usa o texto principal"
            value={v?.text}
            onChange={(text) => {
              const rest = list.filter((x) => x.optionId !== option.id);
              set(text.trim() ? [...rest, { stepId: question.id, optionId: option.id, text }] : rest);
            }}
          />
        );
      })}
    </Section>
  );
}
