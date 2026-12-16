import type { Page } from "playwright-core";

export const SEL_CLICAVEL = 'button, a[href], [role="button"], input[type="submit"], input[type="button"], [onclick], label:has(input[type="radio"]), label:has(input[type="checkbox"])';
export const SEL_CAMPO = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="radio"]):not([type="checkbox"]), select, textarea';

export interface Extracao {
  titulo: string;
  lang: string | null;
  textos: string[];
  clicaveis: { indice: number; rotulo: string; tag: string; href: string | null }[];
  campos: { indice: number; tag: string; tipo: string; nome: string; placeholder: string; obrigatorio: boolean }[];
  midias: { url: string; dica: "imagem" | "video" | "lottie" | "fundo"; largura: number; altura: number }[];
  animacoes: { elemento: string; tipo: "css-animation" | "css-transition"; nome: string | null; duracaoMs: number }[];
  estilos: { cor: string; fundo: string; familia: string }[];
}

// Escrito como texto para não depender do que o bundler faz com funções serializadas.
const EXTRATOR = `(function (a) {
  var vis = function (e) {
    var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  var rot = function (e) { return (e.innerText || e.value || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim(); };
  var desc = function (e) { return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).join('.') : ''); };
  var dur = function (s) { var p = String(s).split(',')[0].trim(); return p.endsWith('ms') ? parseFloat(p) : parseFloat(p) * 1000 || 0; };
  var textos = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) {
    var p = n.parentElement; if (!p || /^(SCRIPT|STYLE|NOSCRIPT|PROGRESS|METER|TEMPLATE)$/.test(p.tagName) || !vis(p)) continue;
    var t = n.textContent.replace(/\\s+/g, ' ').trim(); if (t && textos[textos.length - 1] !== t) textos.push(t);
  }
  var clicaveis = [];
  document.querySelectorAll(a.clicavel).forEach(function (e, i) {
    if (!vis(e)) return; var r = rot(e); if (!r) return;
    clicaveis.push({ indice: i, rotulo: r, tag: e.tagName.toLowerCase(), href: e.tagName === 'A' ? e.href : null });
  });
  var campos = [];
  document.querySelectorAll(a.campo).forEach(function (e, i) {
    if (!vis(e)) return;
    campos.push({ indice: i, tag: e.tagName.toLowerCase(), tipo: e.type || 'text', nome: e.name || e.id || '', placeholder: e.placeholder || '', obrigatorio: !!e.required });
  });
  var midias = [];
  document.querySelectorAll('img, video, lottie-player, dotlottie-player, dotlottie-wc, [data-lottie]').forEach(function (e) {
    if (!vis(e)) return; var r = e.getBoundingClientRect(), tag = e.tagName.toLowerCase();
    var url = e.currentSrc || e.src || e.getAttribute('src') || e.getAttribute('data-lottie') || (tag === 'video' && e.querySelector('source') ? e.querySelector('source').src : '');
    if (!url) return;
    midias.push({ url: new URL(url, location.href).href, dica: tag === 'img' ? 'imagem' : tag === 'video' ? 'video' : 'lottie', largura: Math.round(r.width), altura: Math.round(r.height) });
  });
  var animacoes = [], estilos = [];
  document.querySelectorAll('body, body *').forEach(function (e) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|HEAD)$/.test(e.tagName) || !vis(e)) return;
    var cs = getComputedStyle(e);
    var bg = cs.backgroundImage; var m = bg && bg.match(/url\\(["']?([^"')]+)["']?\\)/);
    if (m) { var r2 = e.getBoundingClientRect(); midias.push({ url: new URL(m[1], location.href).href, dica: 'fundo', largura: Math.round(r2.width), altura: Math.round(r2.height) }); }
    if (cs.animationName !== 'none' && dur(cs.animationDuration) > 0) animacoes.push({ elemento: desc(e), tipo: 'css-animation', nome: cs.animationName, duracaoMs: dur(cs.animationDuration) });
    if (cs.transitionProperty !== 'none' && dur(cs.transitionDuration) > 0) animacoes.push({ elemento: desc(e), tipo: 'css-transition', nome: cs.transitionProperty, duracaoMs: dur(cs.transitionDuration) });
    if (/^(BODY|H1|H2|H3|P|BUTTON|A|LABEL|INPUT)$/.test(e.tagName))
      estilos.push({ cor: cs.color, fundo: cs.backgroundColor, familia: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim() });
  });
  // O título da aba costuma ser o mesmo em todas as telas; o primeiro cabeçalho visível diz qual é a tela.
  var cab = '';
  ['h1', 'h2', '[role="heading"]', 'h3'].some(function (s) {
    var l = document.querySelectorAll(s);
    for (var i = 0; i < l.length; i++) { if (vis(l[i]) && rot(l[i])) { cab = rot(l[i]); return true; } }
    return false;
  });
  // Construtores de página costumam usar só divs: aí o título é o texto de maior fonte (o primeiro, no empate).
  if (!cab) {
    var maior = 0, w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n2;
    while ((n2 = w2.nextNode())) {
      var p2 = n2.parentElement; if (!p2 || /^(SCRIPT|STYLE|NOSCRIPT|PROGRESS|METER|TEMPLATE)$/.test(p2.tagName) || !vis(p2) || p2.closest(a.clicavel)) continue;
      var t2 = n2.textContent.replace(/\\s+/g, ' ').trim(); if (!/[A-Za-z\\u00C0-\\u024F]{3}/.test(t2)) continue;
      var f = parseFloat(getComputedStyle(p2).fontSize); if (f > maior) { maior = f; cab = t2; }
    }
  }
  return { titulo: (cab || document.title).slice(0, 200), lang: document.documentElement.lang || null, textos: textos, clicaveis: clicaveis, campos: campos, midias: midias, animacoes: animacoes, estilos: estilos };
})`;

export async function extrair(page: Page): Promise<Extracao> {
  const expr = `${EXTRATOR}(${JSON.stringify({ clicavel: SEL_CLICAVEL, campo: SEL_CAMPO })})`;
  for (let tentativa = 0; ; tentativa++) {
    try {
      return (await page.evaluate(expr)) as Extracao;
    } catch (e) {
      if (tentativa >= 4) throw e; // navegação em andamento: tenta de novo
      await page.waitForTimeout(150);
    }
  }
}
