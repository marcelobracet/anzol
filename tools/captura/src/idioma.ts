const PALAVRAS: Record<string, string[]> = {
  "pt": ["você", "para", "seu", "sua", "não", "com", "uma", "quer", "qual", "plano", "continuar"],
  "es": ["usted", "para", "tu", "su", "con", "una", "qué", "cuál", "plan", "continuar", "cargando"],
  "en": ["you", "your", "the", "and", "with", "what", "plan", "continue", "start"],
};
export function detectarIdioma(htmlLang: string | null, texto: string): { detectado: string; metodo: "html-lang" | "heuristica" | "desconhecido" } {
  if (htmlLang && htmlLang.trim()) return { detectado: htmlLang.trim(), metodo: "html-lang" };
  const palavras = texto.toLowerCase().split(/[^\p{L}]+/u);
  let melhor = ""; let max = 0;
  for (const [l, lista] of Object.entries(PALAVRAS)) {
    const n = palavras.filter((p) => lista.includes(p)).length;
    if (n > max) { max = n; melhor = l; }
  }
  return max >= 2 ? { detectado: melhor, metodo: "heuristica" } : { detectado: "desconhecido", metodo: "desconhecido" };
}
