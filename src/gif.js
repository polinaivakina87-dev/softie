// GIF89a with a stable palette and LZW. Runs locally; no encoder service or CDN.
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
export function gifPalette(rgba) {
  const histogram=new Uint32Array(32768);
  for(let i=0;i<rgba.length;i+=4)histogram[((rgba[i]>>3)<<10)|((rgba[i+1]>>3)<<5)|(rgba[i+2]>>3)]++;
  const colors=[];
  for(let i=0;i<histogram.length;i++)if(histogram[i])colors.push({rgb:[(i>>10)*8+4,((i>>5)&31)*8+4,(i&31)*8+4],n:histogram[i]});
  if(!colors.length)colors.push({rgb:[0,0,0],n:1});
  const box=colors=>{const lo=[255,255,255],hi=[0,0,0];let n=0;for(const c of colors){n+=c.n;for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],c.rgb[j]);hi[j]=Math.max(hi[j],c.rgb[j]);}}const ranges=hi.map((v,i)=>v-lo[i]);return {colors,n,axis:ranges.indexOf(Math.max(...ranges)),score:Math.max(...ranges)*Math.sqrt(n)};};
  const boxes=[box(colors)];
  while(boxes.length<256){
    let index=-1;for(let i=0;i<boxes.length;i++)if(boxes[i].colors.length>1&&(index<0||boxes[i].score>boxes[index].score))index=i;
    if(index<0)break;
    const b=boxes[index],c=b.colors.sort((a,d)=>a.rgb[b.axis]-d.rgb[b.axis]);let sum=0,split=1;
    for(;split<c.length;split++){sum+=c[split-1].n;if(sum>=b.n/2)break;}
    boxes.splice(index,1,box(c.slice(0,split)),box(c.slice(split)));
  }
  const palette=new Uint8Array(768);
  boxes.forEach((b,i)=>{for(let k=0;k<3;k++)palette[i*3+k]=Math.round(b.colors.reduce((sum,c)=>sum+c.rgb[k]*c.n,0)/b.n);});
  const lookup=new Uint8Array(32768);
  for(let value=0;value<32768;value++){
    const r=(value>>10)*8+4,g=((value>>5)&31)*8+4,b=(value&31)*8+4;let best=Infinity,index=0;
    for(let i=0;i<boxes.length;i++){const d=(r-palette[i*3])**2+(g-palette[i*3+1])**2+(b-palette[i*3+2])**2;if(d<best){best=d;index=i;}}
    lookup[value]=index;
  }
  return {palette,lookup};
}
export function gifIndices(rgba,width,lookup){
  const indices=new Uint8Array(rgba.length/4),channel=(v,d)=>Math.max(0,Math.min(31,(v+d)>>3));
  for(let i=0;i<indices.length;i++){const d=(BAYER[(Math.floor(i/width)%4)*4+i%4]-7.5)*.8,k=i*4;indices[i]=lookup[(channel(rgba[k],d)<<10)|(channel(rgba[k+1],d)<<5)|channel(rgba[k+2],d)];}
  return indices;
}
export function gifLzw(indices){
  const bytes=[];let bits=0,bitCount=0,codeSize=9,decoderNext=258,previous=false;
  function emit(code){bits|=code<<bitCount;bitCount+=codeSize;while(bitCount>=8){bytes.push(bits&255);bits>>>=8;bitCount-=8;}
    if(code===256){codeSize=9;decoderNext=258;previous=false;}
    else if(code!==257){if(previous&&decoderNext<4096){decoderNext++;if(decoderNext===(1<<codeSize)&&codeSize<12)codeSize++;}previous=true;}
  }
  let dict=new Map(),next=258,prefix=indices[0];emit(256);
  for(let i=1;i<indices.length;i++){
    const k=indices[i],key=prefix*256+k,entry=dict.get(key);
    if(entry!==undefined){prefix=entry;continue;}
    emit(prefix);
    if(next<4096)dict.set(key,next++);else {emit(256);dict.clear();next=258;}
    prefix=k;
  }
  if(indices.length)emit(prefix);emit(257);if(bitCount)bytes.push(bits&255);return Uint8Array.from(bytes);
}
export function createGif(width,height,palette){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>2048||height>2048||palette.length!==768)throw Error('Некорректный размер GIF.');
  const parts=[],add=values=>parts.push(Uint8Array.from(values)),word=n=>[n&255,n>>8];let frames=0,finished=false;
  add([71,73,70,56,57,97,...word(width),...word(height),247,0,0]);parts.push(palette);
  add([33,255,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1,0,0,0]);
  return {
    frame(indices,delay){
      if(finished||indices.length!==width*height)throw Error('Некорректный кадр GIF.');
      add([33,249,4,4,...word(Math.max(2,Math.round(delay))),0,0,44,0,0,0,0,...word(width),...word(height),0,8]);
      const data=gifLzw(indices);for(let i=0;i<data.length;i+=255){const block=data.subarray(i,i+255);add([block.length]);parts.push(block);}add([0]);frames++;
    },
    finish(){if(!frames||finished)throw Error('GIF не содержит кадров.');finished=true;add([59]);return new Blob(parts,{type:'image/gif'});}
  };
}
