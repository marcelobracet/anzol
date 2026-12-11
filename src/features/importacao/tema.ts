import { DEFAULT_THEME, type Theme } from "@/features/quiz/document/schema";
import type { Captura } from "./captura";

type Rgb = [number, number, number];

const hexParaRgb = (hex: string): Rgb | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbParaHex = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

// Luminância relativa e contraste do WCAG 2.
const luminancia = ([r, g, b]: Rgb) => {
  const canal = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
};
export const contraste = (a: Rgb, b: Rgb) => {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
};
const saturacao = ([r, g, b]: Rgb) => {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  return max === 0 ? 0 : (max - min) / max;
};
const misturar = (a: Rgb, b: Rgb, peso: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * peso) as Rgb;

const BRANCO: Rgb = [255, 255, 255];
const PRETO: Rgb = [24, 24, 27];

// Fundo = cor mais usada; texto = a de maior contraste com o fundo; primária e destaque = as cores
// saturadas mais usadas; superfície = o fundo puxado 4% para o texto.
function cores(captura: Captura, avisos: string[]): Theme["colors"] {
  const lista = captura.cores.flatMap((c) => {
    const rgb = hexParaRgb(c.valor);
    return rgb ? [{ rgb, usos: c.usos }] : [];
  });
  if (!lista.length) {
    avisos.push("Captura sem cores: o tema usa as cores padrão");
    return DEFAULT_THEME.colors;
  }
  const fundo = lista[0].rgb;
  const candidatosTexto = lista.slice(1).filter((c) => contraste(c.rgb, fundo) >= 4.5);
  const texto = candidatosTexto.length
    ? candidatosTexto.reduce((melhor, c) => (contraste(c.rgb, fundo) > contraste(melhor.rgb, fundo) ? c : melhor)).rgb
    : contraste(BRANCO, fundo) > contraste(PRETO, fundo) ? BRANCO : PRETO;
  const saturadas = lista.filter((c) => saturacao(c.rgb) >= 0.35 && c.rgb !== fundo && c.rgb !== texto);
  const primaria = saturadas[0]?.rgb ?? hexParaRgb(DEFAULT_THEME.colors.primary)!;
  const destaque = saturadas[1]?.rgb ?? primaria;
  if (!saturadas.length) avisos.push("Nenhuma cor de destaque na captura: primária padrão");
  return {
    background: rgbParaHex(fundo),
    text: rgbParaHex(texto),
    surface: rgbParaHex(misturar(fundo, texto, 0.04)),
    primary: rgbParaHex(primaria),
    accent: rgbParaHex(destaque),
  };
}

const SERIFADAS = /serif|georgia|times|playfair|merriweather|garamond|lora|baskerville|cormorant|libre\s?baskerville/i;
const GEOMETRICAS = /montserrat|raleway|nunito|quicksand|futura|gotham|outfit|urbanist|lexend|sora|poppins/i;

// Família capturada → a mais próxima das cinco fontes do Anzol.
function fonte(captura: Captura, avisos: string[]): Theme["font"] {
  const familia = captura.fontes[0]?.familia ?? "";
  const nome = familia.toLowerCase().replace(/\s+/g, " ");
  if (nome.includes("dm sans")) return "dm-sans";
  for (const exata of ["inter", "manrope", "poppins", "lora"] as const) if (nome.includes(exata)) return exata;
  if (/sans-serif/.test(nome)) return "inter";
  if (SERIFADAS.test(nome)) return avisarFonte(avisos, familia, "lora");
  if (GEOMETRICAS.test(nome)) return avisarFonte(avisos, familia, "poppins");
  return familia ? avisarFonte(avisos, familia, "inter") : "inter";
}

function avisarFonte(avisos: string[], familia: string, escolhida: Theme["font"]): Theme["font"] {
  avisos.push(`Fonte "${familia}" não existe no Anzol: usando ${escolhida}`);
  return escolhida;
}

export function montarTema(captura: Captura, avisos: string[]): Theme {
  return { colors: cores(captura, avisos), font: fonte(captura, avisos), radius: DEFAULT_THEME.radius };
}
