export const FORMATS = { poster: [1080, 1350], square: [1080, 1080], story: [1080, 1920] };
export const PALETTES = {
  electric: { name: 'Электрик', colors: ['#5360ff', '#c8f42c', '#d2b5f6', '#fff9e9'], hue: 0 },
  candy: { name: 'Конфетная', colors: ['#ff96c5', '#cc2e5e', '#fdf2b1', '#a8d7f0'], hue: 80 },
  garden: { name: 'Кислотный сад', colors: ['#35df37', '#e7fc33', '#2046fa', '#f8ead2'], hue: -65 },
  sunset: { name: 'Закат', colors: ['#ff704c', '#ffd29e', '#dd7bb9', '#8765cb'], hue: 150 }
};
export const FONTS = { poster: { name: 'Плакатный', family: '"Oswald", "Arial Narrow", Impact, sans-serif', weight: 500 }, grotesk: { name: 'Гротеск', family: 'Arial, Helvetica, sans-serif', weight: 900 }, serif: { name: 'Антиква', family: 'Georgia, serif', weight: 700 }, mono: { name: 'Моно', family: '"Courier New", monospace', weight: 700 }, rounded: { name: 'Мягкий', family: '"Trebuchet MS", Arial, sans-serif', weight: 700 } };
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const defaults = () => ({ name: 'Маленькие радости', format: 'poster', palette: 'electric', customColors: null, customBase: 'electric', generatedColors: null, style: 'dream', detail: 65, softness: 100, grain: 18, saturation: 105, textVisible: true, motion: {preset:'none',amount:35,duration:8}, source: './flowers.png', generated: null, demo: true, layers: [
  { id: 'headline', text: 'ЦВЕТИ\nВ СВОЁМ\nТЕМПЕ.', x: .065, y: .055, size: 110, font: 'grotesk', color: '#ffffff', align: 'left', width: .87, lineHeight: .88 },
  { id: 'caption', text: 'маленькие радости,\nбольшие чувства.', x: .06, y: .86, size: 32, font: 'grotesk', color: '#ffffff', align: 'left', width: .7, lineHeight: .95 },
  { id: 'signature', text: 'MADE OF LITTLE THINGS  /  2026', x: .06, y: .963, size: 14, font: 'mono', color: '#ffffff', align: 'left', width: .88, lineHeight: 1 }
] });
export function newLayer() { return { id: crypto.randomUUID(), text: 'ЧТО-ТО\nПРЕКРАСНОЕ', x: .1, y: .45, size: 66, font: 'grotesk', color: '#ffffff', align: 'left', width: .8, lineHeight: .95 }; }
export function wrapText(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        const space = line.lastIndexOf(' ');
        if (space > 0) { lines.push(line.slice(0, space)); line = line.slice(space + 1) + char; }
        else { lines.push(line); line = char; }
      } else line += char;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
export function moveLayer(layer, x, y, bounds, width, height) {
  layer.x = clamp(x, 0, Math.max(0, 1 - bounds.width / width));
  layer.y = clamp(y, 0, Math.max(0, 1 - bounds.height / height));
}
export function historyStore(limit = 30) {
  const past = [], future = [];
  return {
    push(state) { past.push(structuredClone(state)); if (past.length > limit) past.shift(); future.length = 0; },
    undo(state) { if (!past.length) return null; future.push(structuredClone(state)); return past.pop(); },
    redo(state) { if (!future.length) return null; past.push(structuredClone(state)); return future.pop(); },
    get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; }
  };
}
