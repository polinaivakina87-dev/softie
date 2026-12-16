import {createRenderer, drawTextLayers} from './renderer.js';
import {FORMATS,FONTS} from './model.js';
import {motionSettings,motionPhase,motionSize} from './motion-model.js';
import {createMotionRenderer} from './motion-renderer.js';
import {gifPalette,gifIndices,createGif} from './gif.js';

export function initMotion({getState,getImage,change,toast}) {
  const $=s=>document.querySelector(s),canvas=$('#motion-preview');
  const background=document.createElement('canvas'),text=document.createElement('canvas'),renderBackground=createRenderer();
  let engine,cache,imageCache,settings=motionSettings(getState()),elapsed=0,last=0,painted=0,frame=0,paused=true,suspended=false,failed=false,exporting=false,cancelExport=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function updateUi(){
    document.querySelectorAll('[data-motion]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.motion===settings.preset)));
    $('#motion-amount').value=settings.amount;$('#motion-amount-value').textContent=`${settings.amount}%`;
    $('#motion-amount').style.setProperty('--progress',`${settings.amount}%`);$('#motion-speed').value=settings.duration;
    $('#motion-play').disabled=settings.preset==='none'||failed;
    $('#motion-play').textContent=paused?'Воспроизвести':'Пауза';$('#motion-play').setAttribute('aria-pressed',String(!paused));
    $('#motion-status').textContent=failed?'Анимация недоступна в этом браузере':settings.preset==='none'?'Анимация выключена':paused?'На паузе':'Предпросмотр на холсте';
    $('#motion-save').disabled=settings.preset==='none'||failed||exporting;
    $('#export-motion').hidden=settings.preset==='none';$('#export-motion').disabled=failed||exporting;
  }
  function stop(){cancelAnimationFrame(frame);frame=0;last=0;}
  function error(e){failed=true;stop();canvas.hidden=true;updateUi();toast(e.message);}
  function tick(now){
    frame=0;if(paused||suspended||document.hidden||settings.preset==='none'||failed)return;
    if(last)elapsed+=Math.min(now-last,100);last=now;
    if(now-painted>=1000/30){try{engine.draw(settings,motionPhase(elapsed,settings.duration));painted=now;}catch(e){error(e);return;}}
    frame=requestAnimationFrame(tick);
  }
  function start(){if(!frame&&!paused&&!suspended&&!document.hidden&&settings.preset!=='none'&&!failed)frame=requestAnimationFrame(tick);}
  function textures(state,image){
    renderBackground(background,image,{...state,textVisible:false});
    const [w,h]=FORMATS[state.format];text.width=w;text.height=h;drawTextLayers(text.getContext('2d'),state,w,h);
  }
  function sync(isSuspended=false){
    suspended=isSuspended;settings=motionSettings(getState());updateUi();
    if(suspended||settings.preset==='none'||failed||!getImage()){canvas.hidden=true;stop();return;}
    try{
      if(!engine)engine=createMotionRenderer(canvas);
      const state=getState(),key=JSON.stringify([state.format,state.palette,state.generatedPalette,state.customColors,state.customBase,state.generatedColors,state.softness,state.grain,state.saturation,state.detail,state.textVisible,state.layers]);
      if(key!==cache||getImage()!==imageCache){textures(state,getImage());engine.upload(background,text);cache=key;imageCache=getImage();}
      canvas.hidden=false;engine.draw(settings,motionPhase(elapsed,settings.duration));start();
    }catch(e){error(e);}
  }
  document.querySelectorAll('[data-motion]').forEach(button=>button.onclick=()=>{
    const preset=button.dataset.motion;if(settings.preset===preset)return;
    elapsed=0;paused=reduced.matches||preset==='none';change({preset});
  });
  let recorded=false;
  $('#motion-amount').oninput=e=>{change({amount:Number(e.target.value)},!recorded);recorded=true;};
  $('#motion-amount').onchange=()=>{recorded=false;};$('#motion-amount').onblur=()=>{recorded=false;};
  $('#motion-speed').onchange=e=>change({duration:Number(e.target.value)});
  $('#motion-play').onclick=()=>{paused=!paused;updateUi();if(paused)stop();else start();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else start();});
  reduced.addEventListener('change',()=>{if(reduced.matches){paused=true;stop();updateUi();}});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();error(Error('Браузер приостановил анимацию. Статичный постер можно сохранить.'));});
  canvas.addEventListener('webglcontextrestored',()=>{engine=null;cache=null;failed=false;sync(suspended);});

  async function saveGif(){
    if(exporting||failed||settings.preset==='none'||!getImage())return;
    const snapshot=structuredClone(getState()),image=getImage(),motion=motionSettings(snapshot);
    exporting=true;cancelExport=false;updateUi();$('#motion-export-progress').hidden=false;$('#motion-cancel').hidden=false;
    if($('#export-dialog').open)$('#export-dialog').close();
    let outputEngine;
    try{
      await Promise.allSettled(snapshot.layers.map(layer=>{const font=FONTS[layer.font];return document.fonts.load(`${font.weight} ${layer.size}px ${font.family}`,layer.text||'Aa');}));
      const bg=document.createElement('canvas'),ink=document.createElement('canvas'),out=document.createElement('canvas'),read=document.createElement('canvas');
      createRenderer()(bg,image,{...snapshot,textVisible:false});ink.width=bg.width;ink.height=bg.height;drawTextLayers(ink.getContext('2d'),snapshot,bg.width,bg.height);
      const [w,h]=motionSize(snapshot.format);read.width=w;read.height=h;const ctx=read.getContext('2d',{willReadFrequently:true});
      outputEngine=createMotionRenderer(out);outputEngine.upload(bg,ink,w,h);outputEngine.draw(motion,0);ctx.drawImage(out,0,0);
      const {palette,lookup}=gifPalette(ctx.getImageData(0,0,w,h).data),gif=createGif(w,h,palette),count=motion.duration*12;
      for(let i=0;i<count;i++){
        if(cancelExport)throw Error('Сохранение GIF отменено.');
        outputEngine.draw(motion,Math.PI*2*i/count);ctx.drawImage(out,0,0);
        // Alternate 80/90 ms delays for exactly 12 fps and a seamless whole-number-second loop.
        const delay=Math.round((i+1)*100/12)-Math.round(i*100/12);
        gif.frame(gifIndices(ctx.getImageData(0,0,w,h).data,w,lookup),delay);
        $('#motion-export-progress').textContent=`Собираем GIF · ${Math.round((i+1)/count*100)}%`;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(cancelExport)throw Error('Сохранение GIF отменено.');
      const url=URL.createObjectURL(gif.finish()),a=document.createElement('a');a.href=url;a.download=`${snapshot.name.replace(/[^\p{L}\p{N}\s_-]/gu,'').trim()||'softie'}-${motion.preset}.gif`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      toast('Анимация сохранена в GIF.');
    }catch(e){toast(e.message||'Не удалось сохранить анимацию.');}
    finally{outputEngine?.dispose();exporting=false;$('#motion-export-progress').hidden=true;$('#motion-cancel').hidden=true;updateUi();}
  }
  $('#motion-save').onclick=saveGif;$('#export-motion').onclick=saveGif;$('#motion-cancel').onclick=()=>{cancelExport=true;};
  return {sync,get exporting(){return exporting;}};
}
