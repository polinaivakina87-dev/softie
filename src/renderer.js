import { FORMATS, FONTS, wrapText } from './model.js';
import {paletteTransform,createPaletteLut,recolorPixels} from './palette.js';

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Не удалось прочитать изображение. Попробуйте JPG, PNG или WebP.')); img.src = src;
  });
}
function cover(ctx, img, w, h) {
  const scale = Math.max(w / img.width, h / img.height), dw = img.width * scale, dh = img.height * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
export function layoutText(ctx, layer, w, h) {
  const sticker = layer.treatment === 'sticker';
  const padX = sticker ? layer.size * .16 : 0, padY = sticker ? layer.size * .12 : 0;
  const available = sticker ? Math.min(layer.width, 1) * w : Math.min(layer.width, 1 - layer.x) * w;
  const text = wrapText(ctx, layer.text, Math.max(1, available - padX * 2));
  const widths = text.map(line => ctx.measureText(line).width);
  const textWidth = Math.max(1, ...widths), width = textWidth + padX * 2;
  const step = layer.size * (sticker ? Math.max(1.08, layer.lineHeight) : layer.lineHeight);
  const height = Math.max(layer.size, (text.length - 1) * step + layer.size) + padY * 2;
  const x = sticker ? Math.max(0, Math.min(layer.x * w, w - width)) : layer.x * w;
  const y = Math.max(0, Math.min(layer.y * h, h - height));
  const alignment = layer.align === 'center' ? .5 : layer.align === 'right' ? 1 : 0;
  const lines = text.map((text, i) => ({ text, width: widths[i], x: x + padX + (textWidth - widths[i]) * alignment, y: y + padY + i * step }));
  return { id: layer.id, x, y, width, height, lines, padX, padY };
}
function paperStrip(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y); ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut); ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h); ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut); ctx.lineTo(x, y + cut);
  ctx.closePath(); ctx.fill();
}
export function createRenderer() {
  const background = document.createElement('canvas'), noise = document.createElement('canvas');
  noise.width = 400; noise.height = 600;
  const nctx = noise.getContext('2d'), pixels = nctx.createImageData(400, 600);
  let seed = 47;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = seed >>> 24;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v; pixels.data[i + 3] = 255;
  }
  nctx.putImageData(pixels, 0, 0);
  let cacheKey, cachedImage;
  return function render(canvas, image, state, original = false) {
    const [w, h] = FORMATS[state.format];
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    if (original) { ctx.clearRect(0, 0, w, h); cover(ctx, image, w, h); return []; }
    const key = JSON.stringify([state.format, state.palette, state.generatedPalette, state.customColors, state.customBase, state.generatedColors, state.softness, state.grain, state.saturation, state.detail]);
    if (key !== cacheKey || image !== cachedImage) {
      background.width = w; background.height = h;
      const b = background.getContext('2d');
      b.fillStyle = '#6263f8'; b.fillRect(0, 0, w, h);
      const transform = paletteTransform(state), hue = transform.hue;
      b.filter = `saturate(${state.saturation}%) hue-rotate(${hue}deg) blur(${(100 - state.detail) / 100 + state.softness / 65}px)`;
      cover(b, image, w, h); b.filter = 'none';
      if (state.softness > 0) {
        b.globalCompositeOperation = 'screen'; b.globalAlpha = state.softness / 420;
        b.filter = 'blur(15px)'; cover(b, image, w, h); b.filter = 'none'; b.globalAlpha = 1; b.globalCompositeOperation = 'source-over';
      }
      if (transform.source) {
        const lut = createPaletteLut(transform.source, transform.target);
        if (lut) {const imageData = b.getImageData(0, 0, w, h); recolorPixels(imageData.data, lut); b.putImageData(imageData, 0, 0);}
      }
      b.globalCompositeOperation = 'soft-light'; b.globalAlpha = state.grain / 100;
      b.drawImage(noise, 0, 0, w, h); b.globalAlpha = 1; b.globalCompositeOperation = 'source-over';
      cacheKey = key; cachedImage = image;
    }
    ctx.drawImage(background, 0, 0);
    return drawTextLayers(ctx, state, w, h);
  };
}

// Typography stays still and sharp over animated imagery. Shared with PNG and GIF export.
export function drawTextLayers(ctx, state, w, h) {
    if (!state.textVisible) return [];
    return state.layers.map(layer => {
      const f = FONTS[layer.font];
      ctx.font = `${f.weight} ${layer.size}px ${f.family}`;
      const box = layoutText(ctx, layer, w, h), sticker = layer.treatment === 'sticker';
      if (sticker) {
        ctx.fillStyle = layer.paper || '#ffb8d2';
        for (const line of box.lines) {
          if (line.text.trim()) paperStrip(ctx, line.x - box.padX, line.y - box.padY, line.width + box.padX * 2, layer.size + box.padY * 2, layer.size * .12);
        }
      }
      ctx.fillStyle = layer.color; ctx.textBaseline = sticker ? 'alphabetic' : 'top'; ctx.textAlign = 'left';
      for (const line of box.lines) {
        let y = line.y;
        if (sticker) {
          const metrics = ctx.measureText(line.text);
          const ascent = metrics.actualBoundingBoxAscent, descent = metrics.actualBoundingBoxDescent;
          y += (layer.size - ascent - descent) / 2 + ascent;
        }
        ctx.fillText(line.text, line.x, y);
      }
      return box;
    });
}
