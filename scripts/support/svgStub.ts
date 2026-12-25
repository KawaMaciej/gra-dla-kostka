/**
 * Minimalny zamiennik DOMParser dla testów w Node (bez przeglądarki).
 * Obsługuje tylko to, czego używa parseSvg: <svg> z viewBox i <path d="…"/>.
 * Import tego modułu instaluje stub (efekt uboczny).
 */
const element = (tag: string) => ({
  id: '',
  getAttribute: (name: string) =>
    tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null,
});

(globalThis as any).DOMParser = class {
  parseFromString(svg: string) {
    const clean = svg.replace(/<!--[\s\S]*?-->/g, '');
    const root = element(clean.match(/<svg[^>]*>/)![0]);
    const paths = (clean.match(/<path[\s\S]*?\/>/g) ?? []).map(element);
    return { querySelector: () => ({ ...root, querySelectorAll: () => paths }) };
  }
};
