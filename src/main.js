import { defaults, PALETTES, FONTS, FORMATS, clamp, newLayer, moveLayer, historyStore } from './model.js';
import { createRenderer, loadImage } from './renderer.js';
import { mount, icon } from './ui.js';
import { initMotion } from './motion.js';
import {COLOR_ROLES,paletteFor,customPalettePatch,normalizeHex} from './palette.js';

mount(PALETTES, FONTS);
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#poster'), renderer = createRenderer(), history = historyStore();
let state = defaults(), selected = 'headline', showSelection = false, original = false;
let sourceImage, currentImage, bounds = [], busy = false, importMode = 'photo', toastTimer, frame;
let revision = 0, dirty = false;
const imageCache = new Map();
const motion = initMotion({getState:()=>state,getImage:()=>currentImage,toast,change:(patch,record=true)=>{if(record)remember();state.motion={...state.motion,...patch};original=false;sync();render();}});
const currentLayer = () => state.layers.find(l => l.id === selected);
function showPanel(panel) {
  $('.editor').dataset.panel = panel;
  $$('[data-panel-target]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.panelTarget === panel)));
}
$$('[data-panel-target]').forEach(button => button.onclick = () => showPanel(button.dataset.panelTarget));
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4500); }
function remember() { history.push(state); revision++; dirty = true; }
function setValue(id, value) { if (document.activeElement !== $(id)) $(id).value = value; }
function render() {
  if (!currentImage) return;
  bounds = renderer(canvas, original ? sourceImage : currentImage, state, original);
  motion.sync(original || busy);
  const [w, h] = FORMATS[state.format];
  $('#dimensions').textContent = `${w} × ${h} px`;
  $('#artboard').style.aspectRatio = `${w}/${h}`;
  const handles = $('#text-handles');
  const old = new Map([...handles.children].map(node => [node.dataset.id, node]));
  for (const box of bounds) {
    let node = old.get(box.id);
    if (!node) {
      node = document.createElement('button'); node.className = 'text-handle'; node.dataset.id = box.id;
      node.addEventListener('pointerdown', beginDrag); node.addEventListener('keydown', moveByKey);
      node.addEventListener('dblclick', () => { selected = box.id; showPanel('text'); sync(); $('#text-content').focus(); $('#text-content').select(); });
      handles.append(node);
    }
    node.classList.toggle('chosen', showSelection && selected === box.id);
    node.setAttribute('aria-label', `Переместить текст: ${state.layers.find(l => l.id === box.id).text.replaceAll('\n', ' ')}`);
    Object.assign(node.style, { left: `${box.x / w * 100}%`, top: `${box.y / h * 100}%`, width: `${box.width / w * 100}%`, height: `${box.height / h * 100}%` });
    old.delete(box.id);
  }
  old.forEach(node => node.remove());
  $('#compare').setAttribute('aria-pressed', String(original));
  $('#undo').disabled = !history.canUndo || busy; $('#redo').disabled = !history.canRedo || busy;
}
function scheduleRender() { cancelAnimationFrame(frame); frame = requestAnimationFrame(render); }
function loadTextFont(layer) {
  const font = FONTS[layer.font];
  return document.fonts.load(`${font.weight} ${layer.size}px ${font.family}`, layer.text || 'Aa');
}
document.fonts.addEventListener('loadingdone', scheduleRender);
function fit() {
  const [w, h] = FORMATS[state.format], stage = $('#stage');
  const styles = getComputedStyle(stage);
  const availableWidth = stage.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
  const availableHeight = window.innerWidth <= 700 ? Math.min(480, window.innerHeight * .55) : stage.clientHeight - parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom) - 30;
  const width = Math.max(1, Math.min(availableWidth, availableHeight * w / h, 620));
  $('#artboard').style.width = `${width}px`;
  stage.style.setProperty('--board-width', `${width}px`);
  $('.artboard-info').style.width = `${width}px`;
}
function sync() {
  for (const el of $$('[data-setting]')) { el.value = state[el.dataset.setting]; const p = (Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min)) * 100; el.style.setProperty('--progress', `${p}%`); $(`#${el.id}-value`).textContent = el.value; }
  $$('[data-palette]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.palette === state.palette)));
  $('#palette-name').textContent = paletteFor(state).name;
  $('#custom-palette-fields').hidden = state.palette !== 'custom';
  const customColors = customPalettePatch(state).customColors;
  customColors.forEach((color, i) => {setValue(`#palette-color-${i}`, color); setValue(`#palette-hex-${i}`, color.toUpperCase());});
  $$('.custom-palette-preview i').forEach((el,i) => el.style.background = customColors[i]);
  $$('[data-text-palette]').forEach((button,i) => {const color=paletteFor(state).colors[i];button.style.background=color;button.setAttribute('aria-label',`${COLOR_ROLES[i]} цвет для текста: ${color}`);button.setAttribute('aria-pressed',String(currentLayer()?.color.toLowerCase()===color.toLowerCase()));});
  $$('[data-style]').forEach(el => { el.classList.toggle('selected', el.dataset.style === state.style); el.setAttribute('aria-pressed', String(el.dataset.style === state.style)); });
  $('#text-visible').checked = state.textVisible; $('#format').value = state.format; setValue('#project-name', state.name);
  $('#source-thumb').src = state.source;
  $('#source-name').textContent = state.sourceName || 'Цветы';
  $('#source-kind').textContent = state.demo ? 'Демо-иллюстрация' : state.generated ? 'Фото + AI-стилизация' : 'Ваша фотография';
  const list = $('#layers'); list.replaceChildren();
  for (const layer of state.layers) {
    const b = document.createElement('button'); b.className = 'layer-button'; b.setAttribute('aria-pressed', String(layer.id === selected));
    const marker = document.createElement('span'); marker.textContent = 'T';
    const name = document.createElement('span'); name.textContent = layer.text.replaceAll('\n', ' ') || 'Пустой текст';
    const more = document.createElement('span'); more.textContent = '⋮';
    b.append(marker, name, more); b.onclick = () => { selected = layer.id; showSelection = true; original = false; sync(); render(); }; list.append(b);
  }
  const layer = currentLayer(); $('#text-settings').hidden = !layer; $('#text-settings').inert = !state.textVisible;
  $('#text-settings').style.opacity = state.textVisible ? 1 : .4;
  if (layer) {
    setValue('#text-content', layer.text); setValue('#font', layer.font); setValue('#font-size', layer.size); setValue('#text-color', layer.color);
    $('#color-hex').textContent = layer.color;
    $$('[data-treatment]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.treatment === (layer.treatment || 'plain'))));
    $('#paper-setting').hidden = layer.treatment !== 'sticker';
    setValue('#paper-color', layer.paper || '#ffb8d2'); $('#paper-hex').textContent = (layer.paper || '#ffb8d2').toUpperCase();
    $$('[data-align]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.align === layer.align)));
  }
  fit();
}
async function getImage(src) {
  if (!imageCache.has(src)) imageCache.set(src, await loadImage(src));
  if (imageCache.size > 6) imageCache.delete(imageCache.keys().next().value);
  return imageCache.get(src);
}
async function refreshImages() { [sourceImage, currentImage] = await Promise.all([getImage(state.source), getImage(state.generated || state.source)]); }
function setBusy(value, message = 'Обрабатываем изображение…') {
  busy = value; $('#loading').hidden = !value; $('#loading strong').textContent = message;
  $$('.panel').forEach(p => p.inert = value); $('#export').disabled = value; $('#format').disabled = value;
  $('#poster').setAttribute('aria-busy', String(value)); $('#status').textContent = value ? message : ''; $('#status').hidden = !value; fit(); render();
}
function pick(mode = 'photo') { if (busy) return; importMode = mode; $('#file').click(); }
async function openFile(file) {
  if (!file || busy) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { toast('Выберите изображение JPG, PNG или WebP.'); return; }
  if (file.size > 20 * 1024 * 1024) { toast('Изображение слишком большое. Максимум — 20 МБ.'); return; }
  const mode = importMode;
  let uploadedPhoto = false;
  setBusy(true, 'Открываем вашу фотографию…');
  try {
    const url = URL.createObjectURL(file);
    let image;
    try { image = await loadImage(url); } finally { URL.revokeObjectURL(url); }
    if (image.width * image.height > 40_000_000) throw Error('Разрешение слишком большое. Уменьшите фото до 40 мегапикселей.');
    // Keep uploaded projects light; the API receives at most a 1600 px input.
    const c = document.createElement('canvas'), scale = Math.min(1, 2000 / Math.max(image.width, image.height));
    c.width = Math.round(image.width * scale); c.height = Math.round(image.height * scale);
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height); const data = c.toDataURL('image/png');
    remember();
    if (mode === 'result') { state.generated = data; state.generatedPalette = state.palette; state.generatedColors = state.palette === 'custom' ? [...state.customColors] : null; }
    else { state.source = data; state.sourceName = file.name; state.generated = null; state.generatedPalette = null; state.generatedColors = null; }
    state.demo = false; original = false;
    await refreshImages(); sync();
    uploadedPhoto = mode === 'photo';
    if (!uploadedPhoto) toast('Результат генерации загружен.');
  } catch (e) { toast(e.message || 'Не удалось открыть файл.'); }
  finally { $('#file').value = ''; setBusy(false); }
  if (uploadedPhoto) await generateIllustration({automatic:true});
}
$('#upload').onclick = () => pick(); $('#upload-new').onclick = () => pick(); $('#file').onchange = e => openFile(e.target.files[0]);
$('#import-result').onclick = () => { $('#ai-dialog').close(); pick('result'); };
$('#compare').onclick = () => { original = !original; render(); };
$('#format').onchange = e => { remember(); state.format = e.target.value; sync(); render(); };
$('#project-name').onchange = e => { remember(); state.name = e.target.value.trim() || 'Мой постер'; sync(); };
for (const el of $$('[data-setting]')) {
  let recorded = false;
  const start = () => { if (!recorded) { remember(); recorded = true; } };
  el.addEventListener('pointerdown', start); el.addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) start(); });
  el.addEventListener('input', () => { start(); state[el.dataset.setting] = Number(el.value); original = false; sync(); scheduleRender(); });
  el.addEventListener('change', () => { recorded = false; }); el.addEventListener('blur', () => { recorded = false; });
}
$$('[data-palette]').forEach(b => b.onclick = () => { if(state.palette===b.dataset.palette)return; remember(); if(b.dataset.palette==='custom')Object.assign(state,customPalettePatch(state));else state.palette=b.dataset.palette; original=false; sync(); render(); });
for (const input of $$('[data-custom-color], [data-custom-hex]')) {
  let recorded = false;
  const index = Number(input.dataset.customColor ?? input.dataset.customHex);
  input.addEventListener('focus', () => {recorded=false;});
  input.addEventListener('input', () => {
    const color=normalizeHex(input.value);if(!color||color===state.customColors?.[index])return;
    if(!recorded){remember();recorded=true;}
    Object.assign(state,customPalettePatch(state));state.customColors[index]=color;
    original=false;sync();scheduleRender();
  });
  input.addEventListener('change', () => {recorded=false;});
  input.addEventListener('blur', () => {if(!normalizeHex(input.value))toast('Введите HEX-цвет: например, #FF88AA.');const color=paletteFor(state).colors[index];input.value=input.type==='color'?color:color.toUpperCase();recorded=false;});
  input.addEventListener('keydown', e => {if(e.key==='Enter'){e.preventDefault();input.blur();}});
}
$$('[data-text-palette]').forEach(button => button.onclick = () => {const layer=currentLayer();if(!layer)return;remember();layer.color=paletteFor(state).colors[Number(button.dataset.textPalette)];showSelection=true;original=false;sync();render();});
const presets = { dream: { softness:100, grain:18, detail:65, saturation:105, palette:'electric' }, clay:{ softness:40, grain:8, detail:40, saturation:90, palette:'candy' }, acid:{ softness:5, grain:40, detail:85, saturation:145, palette:'garden' } };
$$('[data-style]').forEach(b => b.onclick = () => { remember(); state.style = b.dataset.style; const keepCustom=state.palette==='custom';Object.assign(state, presets[state.style]);if(keepCustom)state.palette='custom'; original = false; sync(); render(); });
$('#reset-effects').onclick = () => { remember(); const keepCustom=state.palette==='custom';Object.assign(state, presets.dream, {style:'dream'});if(keepCustom)state.palette='custom'; original = false; sync(); render(); };
$('#text-visible').onchange = e => { remember(); state.textVisible = e.target.checked; original = false; sync(); render(); };
$('#add-text').onclick = () => { if (state.layers.length >= 12) return toast('В одном постере можно создать до 12 текстовых слоёв.'); remember(); const l = newLayer(); state.layers.push(l); selected = l.id; showSelection = true; state.textVisible = true; original = false; sync(); render(); $('#text-content').focus(); $('#text-content').select(); };
function removeText() { if (!currentLayer() || busy) return; remember(); state.layers = state.layers.filter(l => l.id !== selected); selected = state.layers.at(-1)?.id; sync(); render(); }
$('#delete-text').onclick = removeText;
$$('[data-treatment]').forEach(button => button.onclick = () => {
  const layer = currentLayer(), treatment = button.dataset.treatment;
  if (!layer || (layer.treatment || 'plain') === treatment) return;
  remember(); layer.treatment = treatment;
  if (treatment === 'sticker') Object.assign(layer, { font: 'poster', color: '#ff1745', paper: layer.paper || '#ffb8d2' });
  showSelection = true; original = false; sync(); render(); loadTextFont(layer).then(scheduleRender, scheduleRender);
});
for (const [id, key] of [['text-content','text'],['font','font'],['font-size','size'],['text-color','color'],['paper-color','paper']]) {
  let recorded = false;
  $(`#${id}`).addEventListener('focus', () => { recorded = false; });
  $(`#${id}`).addEventListener('input', e => {
    const layer = currentLayer(); if (!layer) return;
    if (key === 'size' && e.target.value === '') return;
    if (!recorded) { remember(); recorded = true; }
    layer[key] = key === 'size' ? clamp(Number(e.target.value) || 12, 12, 240) : e.target.value;
    showSelection = true; original = false; sync(); scheduleRender();
    if (key === 'font' || key === 'text') loadTextFont(layer).then(scheduleRender, scheduleRender);
  });
  $(`#${id}`).addEventListener('change', () => { recorded = false; });
}
$$('[data-align]').forEach(b => b.onclick = () => { if (!currentLayer()) return; remember(); currentLayer().align = b.dataset.align; showSelection = true; sync(); render(); });
$$('[data-position]').forEach(b => b.onclick = () => {
  const layer = currentLayer(), box = bounds.find(b => b.id === selected); if (!layer || !box) return;
  remember(); const p = Number(b.dataset.position), [w,h] = FORMATS[state.format], col = p % 3, row = Math.floor(p / 3);
  moveLayer(layer, .06 + col / 2 * (.88 - box.width / w), .05 + row / 2 * (.9 - box.height / h), box, w, h);
  showSelection = true; render();
});
function beginDrag(e) {
  if (busy || original) return; e.preventDefault();
  e.currentTarget.focus({preventScroll:true});
  selected = e.currentTarget.dataset.id; showSelection = true;
  const layer = currentLayer(), box = bounds.find(b => b.id === selected), rect = canvas.getBoundingClientRect();
  if (!box) return; remember(); sync(); render();
  const target = e.currentTarget, [w,h] = FORMATS[state.format], start = {x:e.clientX, y:e.clientY, lx:box.x/w, ly:box.y/h};
  target.setPointerCapture(e.pointerId);
  const move = event => { moveLayer(layer, start.lx+(event.clientX-start.x)/rect.width, start.ly+(event.clientY-start.y)/rect.height, box,w,h); render(); };
  const end = () => { target.removeEventListener('pointermove',move); target.removeEventListener('pointerup',end); target.removeEventListener('pointercancel',end); };
  target.addEventListener('pointermove',move); target.addEventListener('pointerup',end); target.addEventListener('pointercancel',end);
}
function moveByKey(e) {
  if (!e.key.startsWith('Arrow') || busy) return;
  e.preventDefault(); selected = e.currentTarget.dataset.id; showSelection = true;
  const layer = currentLayer(), box = bounds.find(b => b.id === selected), [w,h] = FORMATS[state.format], step = e.shiftKey ? 10 : 1;
  remember(); moveLayer(layer, box.x/w + (e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0)/w, box.y/h+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)/h, box,w,h); sync(); render();
}
async function travel(redo = false) { if (busy) return; const next = redo ? history.redo(state) : history.undo(state); if (!next) return; revision++; state = next; original = false; if (!currentLayer()) selected = state.layers[0]?.id; setBusy(true,'Возвращаем изменения…'); try { await refreshImages(); sync(); } catch { toast('Не удалось восстановить изображение.'); } finally { setBusy(false); } }
$('#undo').onclick = () => travel(); $('#redo').onclick = () => travel(true);
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.isComposing) return;
  const active = document.activeElement;
  if (['INPUT','TEXTAREA','SELECT'].includes(active?.tagName) || active?.isContentEditable) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z') {e.preventDefault(); travel(e.shiftKey);}
  if ((e.key==='Delete'||e.key==='Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey && showSelection && state.textVisible && !original && currentLayer()) {
    e.preventDefault();
    if (!e.repeat) removeText();
  }
  if(e.key==='Escape'){showSelection=false;render();}
});
let dragDepth = 0;
document.addEventListener('dragenter', e => { if (e.dataTransfer.types.includes('Files')) {e.preventDefault();dragDepth++;$('#drop-overlay').classList.add('visible');} });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) $('#drop-overlay').classList.remove('visible'); });
document.addEventListener('drop', e => { e.preventDefault();dragDepth=0;$('#drop-overlay').classList.remove('visible');importMode='photo';openFile(e.dataTransfer.files[0]); });
$$('[data-close]').forEach(b => b.onclick = () => document.getElementById(b.dataset.close).close());
function exportDimensions() { const scale = Number($('#export-scale').value), [w,h] = FORMATS[state.format]; $('#export-dimensions').textContent = `${w*scale} × ${h*scale} px`; }
$('#export').onclick = () => { if (!currentImage || busy) return; exportDimensions(); $('#export-dialog').showModal(); };
$('#export-scale').onchange = exportDimensions;
$('#save').onclick = async () => {
  $('#save').disabled = true;
  try {
    await Promise.allSettled(state.layers.map(loadTextFont));
    const raw = document.createElement('canvas'); renderer(raw, currentImage, state);
    const scale = Number($('#export-scale').value), out = document.createElement('canvas'); out.width=raw.width*scale;out.height=raw.height*scale;out.getContext('2d').drawImage(raw,0,0,out.width,out.height);
    const type = $('#export-format').value, blob = await new Promise(resolve => out.toBlob(resolve, `image/${type}`, .95));
    if (!blob) throw Error('Не удалось сохранить постер.');
    const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href=url;a.download=`${state.name.replace(/[^\p{L}\p{N}\s_-]/gu,'').trim()||'softie'}-${out.width}x${out.height}.${type==='jpeg'?'jpg':'png'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
    $('#export-dialog').close(); dirty = false; toast('Постер скачан.');
  } catch (e) {toast(e.message);} finally {$('#save').disabled=false;}
};
// Only explicit photo uploads start automatic generation. Demo, undo, style
// changes and imported results never start paid requests.
$('#upload-new').innerHTML = `${icon('plus')}Загрузить фото`;
$('#upload .upload-arrow')?.remove();
$('#ai').innerHTML = `${icon('spark')}Настройки AI ${icon('arrow')}`;
const apiBase = (window.SOFTIE_API_BASE || '').replace(/\/$/,'');
const aiDialog = $('#ai-dialog');
aiDialog.querySelector('h1').textContent = 'AI-стилизация';
aiDialog.querySelector('p').textContent = 'Превратим фото в мягкую объёмную иллюстрацию. Палитра и детализация войдут в описание. Текст останется редактируемым.';
aiDialog.querySelector('.steps').outerHTML = '<div id="ai-status" class="ai-notice">Проверяем подключение…</div><div id="ai-fields" hidden><label class="field-label" for="access-code">Код доступа к студии</label><input id="access-code" class="full-select" type="password" autocomplete="off" placeholder="Код от автора проекта"><label class="field-label" for="ai-quality">Качество генерации</label><select id="ai-quality" class="full-select"><option value="low">Эскиз · экономичный</option><option value="medium">Стандартное · больше деталей</option></select><p class="modal-footnote">Фото отправится в OpenAI. Каждое нажатие — один платный запрос. Обработка обычно занимает несколько минут.</p></div><button id="generate" class="button primary full" disabled>Создать AI-иллюстрацию</button>';
aiDialog.querySelector(':scope > .modal-footnote').textContent = 'Нет подключения? Скопируйте описание, создайте иллюстрацию в доступном вам генераторе и загрузите результат.';
let aiConfig = null;
async function checkApi() {
  if (window.SOFTIE_STATIC_BUILD && !apiBase) {
    aiConfig = null;
    $('#ai-status').textContent = 'AI-генерация на этом сайте пока не подключена. Можно скопировать описание стиля, создать иллюстрацию в своём генераторе и загрузить результат сюда.';
    $('#generate').disabled = true; $('#ai-fields').hidden = true;
    return;
  }
  try {
    const r = await fetch(`${apiBase}/api/config`, {signal:AbortSignal.timeout(8000)});
    if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) throw Error();
    aiConfig = await r.json();
    $('#ai-status').textContent = aiConfig.configured ? (aiConfig.provider==='cloudflare'?'Генерация подключена':`Генерация подключена · не больше ${aiConfig.dailyLimit} запусков в день на всю студию`) : (aiConfig.message || 'Генерация ещё не подключена. Автору нужно проверить настройки сервера.');
    $('#ai-fields').hidden = !aiConfig.configured; $('#generate').disabled = !aiConfig.configured;
    $('#access-code').hidden = !aiConfig.requiresCode; $('label[for="access-code"]').hidden = !aiConfig.requiresCode;
    const cloudflare=aiConfig.provider==='cloudflare';
    $('#ai-quality').hidden=cloudflare; $('label[for="ai-quality"]').hidden=cloudflare;
    $('#ai-fields .modal-footnote').textContent=cloudflare?'Фото обрабатывается Cloudflare AI в пределах бесплатной дневной квоты.':'Фото отправится в OpenAI. Каждое нажатие — один платный запрос.';
  } catch { aiConfig = null; $('#ai-status').textContent = 'Сервер генерации пока недоступен. Редактор продолжает работать. Для подключения посмотрите README проекта.'; $('#generate').disabled = true; $('#ai-fields').hidden = true; }
}
$('#ai').onclick = () => { aiDialog.showModal(); checkApi(); };
function stylePrompt() {return `Transform the uploaded photograph into a playful surreal 3D art-poster illustration. Preserve the recognizable main subject, composition and identity. Use rounded inflated ${state.style==='clay'?'clay':state.style==='acid'?'glossy toy':'soft frosted glass and clay'} forms, soft bloom, tactile materials, analog film grain and dreamy lighting. Color palette: ${paletteFor(state).colors.map((color,i)=>`${['primary','accent','secondary','light'][i]} ${color}`).join(', ')}. Detail level ${state.detail}/100. Keep generous negative space for typography. No text, letters, signatures, watermarks or logos. Do not copy objects from style references. Portrait art direction, charming and contemporary.`;}
$('#copy-prompt').onclick = async () => { const prompt=stylePrompt();try{await navigator.clipboard.writeText(prompt);toast('Описание стиля скопировано. Приложите к нему фото.');}catch{$('#prompt-fallback').hidden=false;$('#prompt-fallback').value=prompt;$('#prompt-fallback').select();} };
async function generateIllustration({automatic=false}={}) {
  if (busy) return;
  setBusy(true,'Проверяем подключение…');
  let errorMessage = '';
  try {
    await checkApi();
    if (!aiConfig?.configured) throw Error($('#ai-status').textContent);
    const code=$('#access-code').value;
    if (aiConfig.requiresCode&&!code) {
      if (!aiDialog.open) aiDialog.showModal();
      $('#access-code').focus();
      return;
    }
    const generationRevision = revision;
    aiDialog.close(); setBusy(true,'Создаём объёмную иллюстрацию…');
    const c = document.createElement('canvas'), maxSide=aiConfig.provider==='cloudflare'?512:1600, scale=Math.min(1,maxSide/Math.max(sourceImage.width,sourceImage.height));c.width=Math.round(sourceImage.width*scale);c.height=Math.round(sourceImage.height*scale);c.getContext('2d').drawImage(sourceImage,0,0,c.width,c.height);
    const r = await fetch(`${apiBase}/api/generate`,{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Code':code},body:JSON.stringify({image:c.toDataURL('image/jpeg',.9),palette:state.palette,colors:state.palette==='custom'?[...state.customColors]:undefined,style:state.style,detail:state.detail,format:state.format,quality:automatic?'low':$('#ai-quality').value}),signal:AbortSignal.timeout(240000)});
    const result = await r.json(); if(!r.ok)throw Error(result.error||'Не удалось создать иллюстрацию.');
    if(!/^data:image\/(png|jpeg|webp);base64,/.test(result.image))throw Error('Сервер вернул неизвестный формат изображения.');
    await getImage(result.image);
    if(revision!==generationRevision)throw Error('Проект изменился во время генерации.');
    remember();state.generated=result.image;state.generatedPalette=state.palette;state.generatedColors=state.palette==='custom'?[...state.customColors]:null;state.demo=false;original=false;await refreshImages();sync();toast('AI-иллюстрация готова.');
  } catch(e) {
    errorMessage=e.name==='TimeoutError'?'Генерация не ответила вовремя. Не повторяйте сразу: запрос мог быть оплачен.':e.message||'Сервер генерации недоступен.';
    toast(errorMessage);
  } finally {
    setBusy(false);
    if (errorMessage) {$('#status').textContent=errorMessage;$('#status').hidden=false;}
  }
}
$('#generate').onclick = () => generateIllustration();
window.addEventListener('resize', fit);
window.addEventListener('beforeunload', e => {if(dirty||busy||motion.exporting){e.preventDefault();e.returnValue='';}});
try {await refreshImages();sync();render();} catch(e){toast(e.message);$('#status').textContent='Загрузите фотографию, чтобы начать';$('#status').hidden=false;}
