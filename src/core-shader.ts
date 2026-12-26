export const coreVertex = /* glsl */ `
varying vec2 uvPoint;
void main() {
  uvPoint = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}
`

export const coreFragment = /* glsl */ `
uniform vec2 resolution;
uniform float time;
uniform float assembly;
uniform float signal;
uniform float mode;
uniform float bootTime;
uniform vec3 accent;
varying vec2 uvPoint;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
float band(float distance, float width) {
  return 1.-smoothstep(width, width+.004, abs(distance));
}
vec2 rotate(vec2 p,float a) {
  float s=sin(a),c=cos(a);
  return mat2(c,-s,s,c)*p;
}
vec3 tunnel(vec2 p,float t) {
  float r=length(p);
  float a=atan(p.y,p.x);
  float flight=smoothstep(.9,2.0,t)*(1.-smoothstep(4.,4.7,t));
  float aperture=.12+smoothstep(.35,1.7,t)*.43;
  vec3 blue=vec3(.08,.50,1.);
  vec3 result=blue*exp(-abs(r-aperture)*53.)*.45;
  result+=vec3(.5,.82,1.)*band(r-aperture,.0025)*.80;
  result+=blue*exp(-r*90.)*2.+blue*exp(-r*3.8)*flight*.24;
  for(int i=0;i<8;i++){
    float slot=float(i)/8.;
    float depth=fract(slot+t*.57);
    float rail=.08+depth*depth*1.18;
    float swath=smoothstep(-.38,.16,sin(a*(3.+mod(float(i),3.))+slot*13.+t*.94));
    float ticks=smoothstep(.2,.5,sin(a*91.+slot*30.));
    float edge=band(r-rail,.0015+depth*.005);
    result+=mix(blue,vec3(.52,.88,1.),swath*.46)*edge*(swath*.95+ticks*.42)*sin(depth*3.14159)*flight;
  }
  float rayID=floor(a*43.+.5);
  float traveling=fract(hash(vec2(rayID,19.))*2.+t*.73);
  float beam=band(fract(a*43.+.5)-.5,.035);
  beam*=exp(-abs(r-traveling*traveling*1.8)*12.);
  result+=mix(blue,vec3(.8,.94,1.),.28)*beam*flight*smoothstep(.05,.4,r)*.88;
  return result;
}

vec3 separatedDiscs(vec2 p,float amount,float t) {
  vec2 q=rotate(p,-.22);
  vec3 sum=vec3(0);
  for(int i=0;i<7;i++){
    float idx=float(i)-3.;
    vec2 disc=q-vec2(idx*.27*amount,idx*.015);
    float radius=.48-abs(idx)*.034;
    float distance=length(disc*vec2(mix(1.,2.8,amount),1.));
    float a=atan(disc.y,disc.x);
    float rim=band(distance-radius,.004)+exp(-abs(distance-radius)*53.)*.25;
    float rings=band(distance-radius*.68,.0018)*.30;
    float sectors=band(sin(a*24.+t*.6+idx),.065)*step(distance,radius)*.18;
    sum+=mix(accent,vec3(.8,.96,1.),.28)*(rim+rings+sectors)*(.85-abs(idx)*.10);
  }
  sum+=accent*(exp(-abs(q.y)*230.)+exp(-abs(q.y)*37.)*.22)*exp(-abs(q.x)*.92)*1.03;
  return sum;
}

void main() {
  vec2 p=(uvPoint-.5)*2.*resolution/min(resolution.x,resolution.y);
  float r=length(p);
  float angle=atan(p.y,p.x);
  float radius=.48 + .06*assembly + signal*.026;
  vec3 ice=vec3(.44,.78,1.);
  vec3 lavender=vec3(.49,.39,1.);
  vec3 gold=vec3(1.,.58,.25);
  vec3 color=vec3(0);
  float reveal=smoothstep(.04,.66,assembly);
  float coreReveal=smoothstep(.16,.7,assembly);

  // Project the sphere's surface into longitude and latitude.
  vec2 sphere=p/radius;
  float z=sqrt(max(0.,1.-dot(sphere,sphere)));
  vec3 normal=vec3(sphere,z);
  vec2 surface=vec2(atan(normal.x,normal.z),asin(clamp(normal.y,-1.,1.)));
  surface.x-=time*.12;
  float n=noise(surface*7.)*.55+noise(surface*17.+2.)*.3+noise(surface*39.)*.15;
  vec3 sun=normalize(vec3(-.83,.56,.38));
  float day=max(0.,dot(sun,normal));
  float rim=pow(1.-z,3.);
  float illuminated=.19+.81*pow(.5+.5*cos(angle-2.56),3.);
  float inside=1.-smoothstep(radius-.003,radius+.002,r);

  float fault=sin(surface.y*29.+n*12.+sin(surface.x*6.)*1.6);
  float continents=smoothstep(.40,.66,n);
  float caustic=pow(max(0.,fault),10.)*continents;
  float longitude=band(sin(surface.x*9.),.029);
  float latitude=band(sin(surface.y*13.),.032);
  float grid=max(longitude,latitude)*.17;
  float scan=exp(-abs(surface.y-sin(time*.9)*1.1)*23.);
  float scanGain=mix(.18,.85,step(.5,mode)*step(mode,2.5));
  vec3 ocean=vec3(.007,.022,.060)+lavender*(.03+n*.08);
  ocean+=ice*(day*day*.20+(caustic*.70+grid)*(.32+day*.85));
  ocean+=accent*(rim*illuminated*.93+scan*scanGain*(.3+continents*.7)*.48);
  ocean+=gold*pow(day,9.)*continents*.29;
  color+=ocean*inside*coreReveal;

  // A thin, hot boundary and longer falloff form the corona.
  float edge=abs(r-radius);
  float plume=noise(vec2(angle*12.+time*.17,r*42.))*.55+noise(vec2(angle*43.,r*18.))*.45;
  float corona=exp(-edge*(13.+36.*plume))*illuminated;
  float flare=pow(.5+.5*cos(angle-2.42),22.);
  color+=(accent*corona*.56 + gold*corona*flare*.53)*(1.-inside*.85)*coreReveal;
  color+=mix(accent,vec3(1.,.95,.9),.72)*exp(-edge*355.)*(.24+illuminated*.92)*coreReveal;
  float rays=pow(max(0.,sin(angle*95.+plume*2.)),7.)*noise(vec2(angle*28.,.2+time*.15));
  color+=accent*rays*exp(-edge*15.)*smoothstep(radius,radius+.035,r)*illuminated*.26*coreReveal;
  color+=lavender*exp(-r*r*3.5)*.17*reveal;

  // Inclined tracks pass behind the sphere on their far side.
  vec2 track=rotate(p,-.37);
  float ellipse=length(track*vec2(1.,2.9));
  float orbitAngle=atan(track.y*2.9,track.x);
  float visible=track.y<0. ? 1. : 1.-inside;
  for(int i=0;i<3;i++) {
    float layer=float(i);
    float rail=.70+layer*.10+(1.-assembly)*.18;
    float direction=orbitAngle+time*(.10+layer*.035);
    float sweep=pow(.5+.5*sin(direction+layer*1.7),8.);
    float segments=smoothstep(.05,.29,sin(orbitAngle*(24.+layer*8.)+layer));
    float line=band(ellipse-rail,.002)*(.12+segments*.40+sweep*.48);
    vec3 tint=mix(accent,gold,layer*.23);
    color+=tint*line*visible*reveal*(.42+step(.8,layer)*.14);
    color+=tint*exp(-abs(ellipse-rail)*110.)*sweep*visible*reveal*.24;
  }

  float dial=band(r-.79,.0015)+band(r-.89,.0015)*.65;
  float ticks=band(sin(angle*96.),.11)*smoothstep(.864,.870,r)*(1.-smoothstep(.881,.888,r));
  float accents=pow(.5+.5*cos(angle-time*.44),14.);
  color+=accent*(dial*.15+ticks*(.27+accents*.42))*reveal;
  color+=gold*band(r-.91,.002)*(smoothstep(.78,.87,sin(angle*4.+.4)))*reveal*.56;
  float pulse=fract(time*.68);
  if(mode>.5 && mode<1.5) {
    color+=accent*band(r-(.56+pulse*.35),.0025)*(1.-pulse)*.56;
  }
  if(mode>2.5 && mode<3.5) {
    float wave=.62+.022*sin(angle*19.+time*7.)*(.20+signal*4.);
    color+=accent*(band(r-wave,.003)+exp(-abs(r-wave)*57.)*.4)*(.25+signal*.8);
  }
  if(mode>3.5) {
    float broken=band(r-.69,.004)*smoothstep(.1,.64,sin(angle*12.+time*.6));
    color+=accent*broken*(.38+.22*sin(time*4.));
  }
  color*=1.-smoothstep(.91,1.27,r)*.84;
  float globe=smoothstep(3.72,4.65,bootTime);
  float split=smoothstep(7.55,8.9,bootTime)*(1.-smoothstep(9.36,10.65,bootTime));
  color=mix(tunnel(p,bootTime),color,globe);
  if(split>.001) color=mix(color,separatedDiscs(p,split,bootTime),min(1.,split*1.45));
  float lock=exp(-abs(bootTime-10.61)*9.)*exp(-abs(r-.60)*7.);
  color+=accent*lock*.56;
  float alpha=clamp(max(max(color.r,color.g),color.b)*1.7+inside*coreReveal*globe*(1.-split),0.,1.);
  gl_FragColor=vec4(clamp(color/max(alpha,.001),0.,1.),alpha);
}
`
