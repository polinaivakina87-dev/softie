// A local GPU effect, no uploads or generative API. Every time-dependent term is periodic.
const vertex=`attribute vec2 position;
varying vec2 uv;
void main(){uv=(position+1.0)*0.5;gl_Position=vec4(position,0.0,1.0);}`;
const fragment=`precision mediump float;
varying vec2 uv;
uniform sampler2D picture;
uniform sampler2D lettering;
uniform float phase;
uniform float amount;
uniform int effect;
void main(){
  vec2 p=uv;
  float a=amount;
  // Pin the outer edges so the poster never exposes empty corners.
  float edge=sin(uv.x*3.14159265)*sin(uv.y*3.14159265);
  if(effect==1){
    p+=a*edge*vec2(sin(uv.y*7.0+phase)+0.35*cos(uv.x*8.0-phase),cos(uv.x*6.0+phase))*0.026;
  }
  if(effect==3){
    float breath=sin(phase);
    p=(uv-0.5)/(1.0+a*0.045*(1.0+breath))+0.5;
    p.x+=sin(uv.y*6.0+phase)*edge*a*0.007;
  }
  vec3 color=texture2D(picture,clamp(p,0.0,1.0)).rgb;
  if(effect==2){
    float band=pow(0.5+0.5*sin(uv.x*5.0+uv.y*3.0-phase),5.0);
    vec3 pearl=0.5+0.5*cos(vec3(0.0,2.1,4.2)+phase+uv.y*3.0);
    color=mix(color,1.0-(1.0-color)*(1.0-pearl*0.65),band*a*0.55);
    color*=1.0-a*0.025*(1.0-band);
  }
  vec4 text=texture2D(lettering,uv);
  gl_FragColor=vec4(mix(color,text.rgb,text.a),1.0);
}`;
export function createMotionRenderer(canvas) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('Анимация недоступна в этом браузере. Попробуйте открыть тул в Chrome или Safari.');
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw Error('Браузер не смог запустить эффект анимации.');}return s;};
  const program=gl.createProgram(),vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);
  gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Не удалось подготовить анимацию.');
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const uniforms=Object.fromEntries(['phase','amount','effect','picture','lettering'].map(name=>[name,gl.getUniformLocation(program,name)]));
  const textures=[gl.createTexture(),gl.createTexture()];
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.uniform1i(uniforms.picture,0);gl.uniform1i(uniforms.lettering,1);
  function upload(source,index){gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,textures[index]);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);}
  return {
    upload(background,text,w=background.width,h=background.height){if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);upload(background,0);upload(text,1);},
    draw(settings,phase){if(gl.isContextLost())throw Error('Анимация приостановлена: браузер освободил графическую память. Обновите страницу после сохранения постера.');gl.uniform1f(uniforms.phase,phase);gl.uniform1f(uniforms.amount,settings.amount/100);gl.uniform1i(uniforms.effect,{none:0,flow:1,shimmer:2,breathe:3}[settings.preset]||0);gl.drawArrays(gl.TRIANGLES,0,6);},
    dispose(){textures.forEach(t=>gl.deleteTexture(t));gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();}
  };
}
