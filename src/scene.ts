import type {Preset} from './metrics'

// Vertex IDs index concentric filaments. The dense and light meshes share their envelope.
const vertex = `#version 300 es
precision highp float;
uniform float t;
uniform float columns;
out vec3 tint;
float hash(float v) { return fract(sin(v*12.9898)*43758.5453); }
void main(){
 float id=float(gl_VertexID);
 float row=floor(id/columns);
 float u=mod(id,columns)/columns * 6.2831853;
 float v=row/112.;
 float dust=step(112.,row);
 float seed=hash(id);
 float h=hash(id+7.);
 float a=u + .09*t + v*.45;
 float b=v*6.2831853 + .7*sin(3.*a+.52*t);
 float pulse=sin(a*3.-t*.7+v*3.)*.67 + cos(a*5.+t*.5-v*4.)*.33;
 float tube=.138+.045*sin(a*4.+t);
 float r=.515+tube*cos(b*1.0+a*2.-t*.36)+.105*pulse;
 float z=tube*sin(b+a*2.-t*.36)+.054*sin(3.*a+t);
 r+=dust*(seed-.34)*(.4+h*.7);
 z+=dust*(hash(id+11.)-.5)*.33;
 vec2 p=vec2(cos(a)*r*1.11,sin(a)*r*.86+z*.80);
 p=mat2(.961,.277,-.277,.961)*p;
 p.y+=.035;
 gl_Position=vec4(p.x*9./16.,p.y,0.,1.);
 float shine=pow(max(0.,cos(a*2.-t*.38+v*.9)),8.);
 float streak=step(.93,hash(row));
 vec3 c=mix(vec3(.035,.30,.97),vec3(.10,1.,.94),.5+.5*sin(a*2.+b*.32-.5*t));
 c=mix(c,vec3(.75,1.,1.),shine*.71);
 c=mix(c,vec3(1.,.52,.19),dust*step(.88,h));
 tint=c*mix(.33+shine*.32+streak*.61,.17+.51*h,dust)*(.45+seed*.65);
 gl_PointSize=mix(1.85+streak*.65,1.25+seed*2.25,dust);
}`
const fragment = `#version 300 es
precision highp float;
in vec3 tint;
out vec4 pixel;
void main(){
 float d=length(gl_PointCoord-.5);
 pixel=vec4(tint*(1.-smoothstep(.05,.5,d)),0.);
}`

export function createScene(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,powerPreference:'high-performance'})
  if(!gl) throw Error('WebGL 2 is unavailable. Check graphics acceleration.')
  const program=gl.createProgram()!
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type)!
    gl.shaderSource(shader,src)
    gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader)!)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Unable to link scene shaders.')
  gl.useProgram(program)
  gl.disable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE)
  const time=gl.getUniformLocation(program,'t')
  const columns=gl.getUniformLocation(program,'columns')
  const ext=gl.getExtension('WEBGL_debug_renderer_info')
  return {
    gpu:String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)),
    draw(ms:number,preset:Preset) {
      const width=preset==='High'?1024:384
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(time,ms/1000)
      gl.uniform1f(columns,width)
      gl.drawArrays(gl.POINTS,0,width*(preset==='High'?136:120))
    }
  }
}

