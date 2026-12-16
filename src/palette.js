import {PALETTES,clamp} from './model.js';

export const COLOR_ROLES=['Основной','Акцент','Дополнительный','Светлый'];
const validColors=colors=>Array.isArray(colors)&&colors.length===4&&colors.every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c));
export function normalizeHex(value){
  if(typeof value!=='string')return null;
  const hex=value.trim().replace(/^#/,'').toLowerCase();
  if(/^[a-f0-9]{3}$/.test(hex))return `#${[...hex].map(c=>c+c).join('')}`;
  return /^[a-f0-9]{6}$/.test(hex)?`#${hex}`:null;
}
export function paletteFor(state){
  if(state.palette==='custom')return {name:'Своя палитра',colors:validColors(state.customColors)?state.customColors:PALETTES.electric.colors};
  return PALETTES[state.palette]||PALETTES.electric;
}
export function customPalettePatch(state){
  if(validColors(state.customColors))return {palette:'custom',customColors:[...state.customColors],customBase:state.customBase||'electric'};
  const base=Object.hasOwn(PALETTES,state.palette)?state.palette:'electric';
  return {palette:'custom',customBase:base,customColors:[...PALETTES[base].colors]};
}
export function paletteTransform(state){
  const generated=state.generated?PALETTES[state.generatedPalette]?.hue||0:0;
  if(state.palette!=='custom')return {hue:(PALETTES[state.palette]?.hue||0)-generated};
  if(state.generated&&state.generatedPalette==='custom'&&validColors(state.generatedColors))return {hue:0,source:state.generatedColors,target:paletteFor(state).colors};
  const base=PALETTES[state.customBase]||PALETTES.electric;
  return {hue:base.hue-generated,source:base.colors,target:paletteFor(state).colors};
}
// OKLab keeps color changes separate from light and shade. A trilinear RGB LUT
// makes full-resolution recoloring practical while the user moves a color picker.
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const srgb=v=>255*(v<=.0031308?12.92*v:1.055*Math.max(0,v)**(1/2.4)-.055);
function lab(r,g,b){
  r=linear(r);g=linear(g);b=linear(b);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
}
function rgb([L,a,b]){
  const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(v=>clamp(srgb(v),0,255));
}
const hexLab=hex=>lab(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
export function createPaletteLut(source,target,size=17){
  if(!validColors(source)||!validColors(target))throw Error('Нужны четыре HEX-цвета.');
  if(source.every((color,i)=>color.toLowerCase()===target[i].toLowerCase()))return null;
  const from=source.map(hexLab),to=target.map(hexLab),data=new Float32Array(size**3*3);
  for(let r=0;r<size;r++)for(let g=0;g<size;g++)for(let b=0;b<size;b++){
    const value=lab(r/(size-1),g/(size-1),b/(size-1));let weight=0,L=0,a=0,c=0;
    for(let i=0;i<4;i++){
      const src=from[i],dst=to[i],distance=.25*(value[0]-src[0])**2+(value[1]-src[1])**2+(value[2]-src[2])**2;
      const w=1/(distance+.00001)**3;
      const light=value[0]<=src[0]?value[0]*dst[0]/Math.max(src[0],.0001):dst[0]+(value[0]-src[0])*(1-dst[0])/Math.max(1-src[0],.0001);
      const shade=clamp(value[0]<=src[0]?value[0]/Math.max(src[0],.0001):(1-value[0])/Math.max(1-src[0],.0001),0,1);
      weight+=w;L+=light*w;a+=(dst[1]-src[1])*shade*w;c+=(dst[2]-src[2])*shade*w;
    }
    data.set(rgb([L/weight,value[1]+a/weight,value[2]+c/weight]),((r*size+g)*size+b)*3);
  }
  return {size,data};
}
export function recolorPixels(pixels,lut){
  if(!lut)return;
  const {size,data}=lut,last=size-1,step=size*3,plane=size*size*3;
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i]*last/255,g=pixels[i+1]*last/255,b=pixels[i+2]*last/255;
    const ri=Math.min(last-1,Math.floor(r)),gi=Math.min(last-1,Math.floor(g)),bi=Math.min(last-1,Math.floor(b));
    const x=r-ri,y=g-gi,z=b-bi,base=ri*plane+gi*step+bi*3;
    for(let c=0;c<3;c++){
      const k=base+c;
      const low=(data[k]*(1-z)+data[k+3]*z)*(1-y)+(data[k+step]*(1-z)+data[k+step+3]*z)*y;
      const high=(data[k+plane]*(1-z)+data[k+plane+3]*z)*(1-y)+(data[k+plane+step]*(1-z)+data[k+plane+step+3]*z)*y;
      pixels[i+c]=low*(1-x)+high*x;
    }
  }
}
