import {FORMATS, clamp} from './model.js';

export const MOTIONS={none:'Без анимации',flow:'Плывёт',shimmer:'Перелив',breathe:'Дыхание'};
export function motionSettings(state) {
  const value=state.motion||{};
  return {preset:Object.hasOwn(MOTIONS,value.preset)?value.preset:'none',amount:Number.isFinite(value.amount)?clamp(value.amount,0,100):35,duration:[5,8,12].includes(value.duration)?value.duration:8};
}
export const motionPhase=(milliseconds,duration)=>((milliseconds/1000/duration)%1)*Math.PI*2;
export function motionSize(format,longest=640){const [w,h]=FORMATS[format];const scale=Math.min(1,longest/Math.max(w,h));return [Math.round(w*scale),Math.round(h*scale)];}
