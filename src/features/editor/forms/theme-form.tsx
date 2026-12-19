"use client";

import type { PageBackground, QuizDocument, Theme } from "@/features/quiz/document/schema";
import { Paintbrush } from "lucide-react";
import { CheckboxField, ColorField, NumberField, Section, SegmentedField, SelectField, TextField } from "../components/fields";
import { MediaField } from "../components/media-field";
import { errorAt, type EditorIssue } from "../document-ops";
import { applyPreset, THEME_PRESETS } from "../theme-presets";
import type { Step } from "@/features/steps/schema";
import { TopForm } from "./top-form";

const PATTERNS = [
  { value: "none", label: "Liso" },
  { value: "grid", label: "Quadros" },
  { value: "dots", label: "Pontos" },
] as const;

const NO_BACKGROUND: PageBackground = { pattern: "none", glow: false, imageOverlay: 40 };

const MODES = [
  { value: "quiz", label: "Quiz + VSL" },
  { value: "vsl", label: "Só VSL" },
] as const;

const FONTS = [
  { value: "inter", label: "Inter" },
  { value: "manrope", label: "Manrope" },
  { value: "poppins", label: "Poppins" },
  { value: "dm-sans", label: "DM Sans" },
  { value: "lora", label: "Lora (serifa)" },
] as const;

const COLORS: { key: keyof Theme["colors"]; label: string }[] = [
  { key: "primary", label: "Primária (botões)" },
  { key: "background", label: "Fundo" },
  { key: "surface", label: "Superfície" },
  { key: "text", label: "Texto" },
  { key: "accent", label: "Destaque" },
];

type Props = {
  theme: Theme;
  settings: QuizDocument["settings"];
  onTheme: (theme: Theme) => void;
  onSettings: (settings: QuizDocument["settings"]) => void;
  tracking: QuizDocument["tracking"];
  onTracking: (tracking: QuizDocument["tracking"]) => void;
  issues?: EditorIssue[];
  cloudName?: string;
  steps?: Step[];
};

export function ThemeForm({ theme, settings, onTheme, onSettings, tracking, onTracking, issues, cloudName, steps = [] }: Props) {
  const background = theme.background ?? NO_BACKGROUND;
  const setBackground = (patch: Partial<PageBackground>) => onTheme({ ...theme, background: { ...background, ...patch } });
  const presetOn = (preset: (typeof THEME_PRESETS)[number]) =>
    (Object.keys(preset.colors) as (keyof Theme["colors"])[]).every((k) => preset.colors[k].toLowerCase() === theme.colors[k].toLowerCase());
  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
          <Paintbrush className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Quiz inteiro</p>
          <h2 className="truncate font-heading font-bold">Tema, navegação e Pixel</h2>
        </div>
      </header>

      <Section title="Modelos prontos">
        <div className="grid grid-cols-5 gap-2">
          {THEME_PRESETS.map((preset) => {
            const on = presetOn(preset);
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={preset.label}
                aria-pressed={on}
                onClick={() => onTheme(applyPreset(theme, preset.id))}
                className={`grid aspect-square place-items-center rounded-lg border-2 ${on ? "border-primary" : "border-border hover:border-muted-foreground"}`}
                style={{ background: preset.colors.background, backgroundImage: swatchPattern(preset), backgroundSize: "6px 6px" }}
              >
                <span className="size-4 rounded-full shadow-sm" style={{ background: preset.colors.primary }} />
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">Troca cores e fundo. Logo, fonte e imagem de fundo ficam como estão.</p>
      </Section>

      <Section title="Cores e letra">
        <div className="grid grid-cols-2 gap-3">
          {COLORS.map(({ key, label }) => (
            <ColorField
              key={key}
              label={label}
              value={theme.colors[key]}
              error={errorAt(issues, "theme", "colors", key)}
              onChange={(value) => onTheme({ ...theme, colors: { ...theme.colors, [key]: value } })}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Fonte" value={theme.font} options={FONTS} onChange={(font) => onTheme({ ...theme, font })} />
          <NumberField label="Arredondamento (px)" min={0} max={32} value={theme.radius} onChange={(r) => onTheme({ ...theme, radius: r ?? 0 })} />
        </div>
        <MediaField
          label="Logo"
          value={theme.logo}
          allowAnimated={false}
          sizing={false}
          cloudName={cloudName}
          onChange={(logo) => onTheme({ ...theme, logo: logo?.kind === "image" ? logo : undefined })}
        />
      </Section>

      <Section title="Fundo da página">
        <SegmentedField label="Desenho" value={background.pattern} options={PATTERNS} onChange={(pattern) => setBackground({ pattern })} />
        <CheckboxField label="Brilho suave nos cantos" checked={background.glow} onChange={(glow) => setBackground({ glow })} />
        <MediaField
          label="Imagem de fundo (opcional)"
          value={background.image}
          allowAnimated={false}
          sizing={false}
          cloudName={cloudName}
          onChange={(image) => setBackground({ image: image?.kind === "image" ? image : undefined })}
        />
        {background.image && (
          <NumberField
            label="Véu sobre a imagem (%)"
            hint="Cor de fundo por cima da imagem, para o texto continuar legível. 0 = imagem pura."
            min={0}
            max={90}
            step={5}
            value={background.imageOverlay}
            onChange={(v) => setBackground({ imageOverlay: v ?? 0 })}
          />
        )}
      </Section>

      <Section title="Formato e navegação">
        <SegmentedField label="O que o visitante vê" value={settings.mode} options={MODES} onChange={(mode) => onSettings({ ...settings, mode })} />
        {settings.mode === "vsl" && (
          <p className="text-xs text-muted-foreground">Só a primeira etapa VSL aparece. As outras ficam guardadas para voltar ao modo quiz.</p>
        )}
        <CheckboxField label="Mostrar barra de progresso" checked={settings.showProgress} onChange={(showProgress) => onSettings({ ...settings, showProgress })} />
        <CheckboxField label="Permitir voltar" checked={settings.allowBack} onChange={(allowBack) => onSettings({ ...settings, allowBack })} />
      </Section>

      <TopForm settings={settings} steps={steps} onSettings={onSettings} cloudName={cloudName} />

      <Section title="Rastreamento">
        <TextField
          label="Meta Pixel ID"
          hint="Pixel no navegador e Conversions API no servidor, com o mesmo event_id. Na UE, só após consentimento."
          maxLength={20}
          value={tracking.metaPixelId}
          onChange={(v) => onTracking({ ...tracking, metaPixelId: v.trim() || undefined })}
          error={errorAt(issues, "tracking", "metaPixelId")}
        />
        <TextField
          label="Google Analytics 4 (ID de medição)"
          hint="G-XXXXXXXXXX do fluxo web. Funil por etapa, lead, checkout, retenção da VSL, scroll e erros. Na UE, só após consentimento."
          maxLength={20}
          value={tracking.ga4MeasurementId}
          onChange={(v) => onTracking({ ...tracking, ga4MeasurementId: v.trim().toUpperCase() || undefined })}
          error={errorAt(issues, "tracking", "ga4MeasurementId")}
        />
      </Section>
    </div>
  );
}

function swatchPattern(preset: (typeof THEME_PRESETS)[number]): string | undefined {
  const line = `${preset.colors.text}22`;
  if (preset.background.pattern === "grid") return `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`;
  if (preset.background.pattern === "dots") return `radial-gradient(${line} 1px, transparent 1px)`;
  return undefined;
}
