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
uniform vec4 voiceAge;
uniform vec4 voiceStrength;
uniform float mode;
uniform float bootTime;
uniform vec3 accent;
uniform sampler2D earthMap;
uniform sampler2D nightMap;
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
  float approach=smoothstep(.9,2.55,t)*(1.-smoothstep(3.44,4.25,t));
  p=rotate(p-.1*approach*vec2(sin(t*1.42),cos(t*.81)),approach*.32);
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
  float gate=(t-2.73)*1.46+.12;
  float gateFade=smoothstep(2.68,2.93,t)*(1.-smoothstep(3.73,4.04,t));
  float ribs=smoothstep(-.24,.3,cos(a*6.+t*.85));
  result+=mix(blue,vec3(.68,.87,1.),.63)*gateFade*ribs*
    (band(r-gate,.005)*.77+exp(-abs(r-gate)*58.)*.34);
  return result;
}

vec3 separatedDiscs(vec2 p,float amount,float t) {
  vec2 q=rotate(p,-.18-.17*amount);
  vec3 sum=vec3(0);
  for(int i=0;i<7;i++){
    float idx=float(i)-3.;
    float stagger=clamp(amount*1.23-abs(idx)*.077,0.,1.);
    vec2 disc=q-vec2(idx*.265*stagger,idx*.014);
    disc=rotate(disc,idx*.096*amount);
    float radius=.46+idx*.028;
    vec2 surface=disc*vec2(mix(1.,2.7+idx*.12,amount),1.);
    float distance=length(surface);
    float a=atan(surface.y,surface.x)+t*(.35+idx*.09);
    float segmented=smoothstep(-.23,.33,sin(a*5.+idx*.65));
    float rim=band(distance-radius,.004)*(.42+segmented*.61)+exp(-abs(distance-radius)*53.)*.25;
    float rings=band(distance-radius*.67,.0018)*.31+band(distance-radius*.48,.0018)*.18;
    float spokes=band(sin(a*12.),.065)*step(distance,radius*.93)*step(radius*.38,distance)*.27;
    float runner=pow(max(0.,cos(a+idx)),18.)*band(distance-radius,.013);
    vec3 tone=mix(accent,vec3(.92,.66,.31),max(0.,idx/7.));
    sum+=tone*(rim+rings+spokes+runner*.63)*(.81-abs(idx)*.08);
  }
  sum+=accent*(exp(-abs(q.y)*230.)+exp(-abs(q.y)*37.)*.22)*exp(-abs(q.x)*.92)*1.03;
  return sum;
}

float beacon(vec2 location,vec2 position,float pulse) {
  vec2 offset=position-location;
  offset.x=min(abs(offset.x),6.2831853-abs(offset.x))*.83;
  float distance=length(offset);
  return exp(-distance*88.)*.8+band(distance-pulse*.15,.006)*(1.-pulse)*.4;
}

vec3 moon(vec2 p,vec3 sunlight,float t,float reveal) {
  float orbit=t*.27;
  vec2 center=vec2(.74+.20*cos(orbit),.27+.10*sin(orbit));
  vec2 local=(p-center)/.104;
  float edge=length(local);
  if(edge>1.) return vec3(0);
  vec3 normal=vec3(local,sqrt(max(0.,1.-dot(local,local))));
  float light=max(0.,dot(normal,sunlight));
  float rocky=noise((local+vec2(1.1,2.))*14.)*.44+noise(local*32.)*.14;
  float maria=smoothstep(.30,.51,noise(local*4.+vec2(1.4,.7)));
  vec3 surface=mix(vec3(.23,.27,.31),vec3(.72,.70,.64),rocky)*(1.-maria*.39);
  return surface*(.10+.90*light)*reveal*(1.-smoothstep(.965,1.,edge));
}

vec3 microphoneWaves(vec2 p) {
  // Project off-axis wavefronts beyond Earth's limb along the console's two signal paths.
  vec2 field=rotate(p,-.57);
  float distance=length(field*vec2(.78,1.48));
  float bearing=atan(field.y*1.48,field.x*.78);
  float lanes=pow(.5+.5*cos(bearing*2.),4.);
  vec3 light=vec3(0);
  for(int i=0;i<4;i++) {
    float strength=voiceStrength[i], age=voiceAge[i];
    if(strength<=.01||age>1.12) continue;
    float front=.46+age*1.28;
    float waviness=sin(bearing*42.-age*19.)*.009*strength;
    float edge=distance-front-waviness;
    float ridge=band(edge,.0045+strength*.008);
    float halo=exp(-abs(edge)*48.)*.39;
    float echo=band(edge+.052,.003)*.35+band(edge+.10,.0018)*.14;
    float spread=smoothstep(0.,.08,age)*(1.-smoothstep(.48,1.12,age));
    vec3 tint=mix(vec3(.11,.43,1.),vec3(.27,1.,.82),.48+.28*cos(float(i)*1.5));
    light+=tint*(ridge+halo+echo)*spread*lanes*(.49+strength*1.34);
  }
  return light;
}

void main() {
  vec2 frame=(uvPoint-.5)*2.*resolution/min(resolution.x,resolution.y);
  float pushIn=smoothstep(3.48,4.2,bootTime)*(1.-smoothstep(4.26,5.37,bootTime));
  vec2 p=(frame-vec2(-.072,.038)*pushIn)/(1.+pushIn*.24);
  float r=length(p);
  float angle=atan(p.y,p.x);
  float radius=.48 + .06*assembly + signal*.026;
  vec3 lavender=vec3(.49,.39,1.);
  vec3 gold=vec3(1.,.58,.25);
  vec3 color=vec3(0);
  float reveal=smoothstep(.04,.66,assembly);
  float coreReveal=smoothstep(.16,.7,assembly);

  // Project the sphere into the equirectangular Blue Marble texture.
  vec2 sphere=p/radius;
  float z=sqrt(max(0.,1.-dot(sphere,sphere)));
  vec3 normal=vec3(sphere,z);
  vec2 tilted=rotate(sphere,-.22);
  vec3 globeNormal=vec3(tilted.x, tilted.y*.966+z*.259, z*.966-tilted.y*.259);
  float scanPass=smoothstep(4.89,6.66,bootTime)*(1.-smoothstep(7.38,9.55,bootTime));
  float longitude=atan(globeNormal.x,globeNormal.z)-.33+time*.056+scanPass*.49+pushIn*.2;
  longitude=mod(longitude+3.1415927,6.2831853)-3.1415927;
  float latitude=asin(clamp(globeNormal.y,-1.,1.));
  vec2 surface=vec2(fract(longitude/6.2831853+.5),latitude/3.1415927+.5);
  vec3 sunlight=normalize(mix(vec3(-.74,.42,.59),vec3(-.92,.27,-.37),scanPass));
  float day=dot(sunlight,normal);
  float rim=pow(1.-z,3.);
  float illuminated=.19+.81*pow(.5+.5*cos(angle-2.56),3.);
  float inside=1.-smoothstep(radius-.003,radius+.002,r);

  if(inside>.0) {
    vec3 terrain=texture2D(earthMap,surface).rgb;
    float sunshine=smoothstep(-.14,.52,day);
    vec3 earth=pow(max(terrain,vec3(.002)),vec3(.93))*(.10+sunshine*.87);
    earth+=vec3(.022,.068,.124)*(.45+sunshine*.55);
    earth+=vec3(.10,.36,.73)*rim*(.28+sunshine*.55);
    if(day<.20) {
      float cities=texture2D(nightMap,surface).r;
      float glow=pow(max(0.,cities-.021),.79)*(1.-smoothstep(-.32,.20,day));
      earth+=vec3(1.,.71,.41)*glow*1.31;
    }
    float scanVisibility=max(scanPass*.71,step(.51,mode)*step(mode,2.49));
    if(scanVisibility>.01) {
      float meridian=band(sin(longitude*12.),.017);
      float parallel=band(sin(latitude*12.),.017);
      float sweep=mix(sin(time*.9)*1.25,1.39-(bootTime-5.10)*1.1,scanPass);
      float scan=exp(-abs(latitude-sweep)*32.);
      float pulse=fract(time*.63);
      vec2 position=vec2(longitude,latitude);
      float contacts=beacon(vec2(-.002,.899),position,pulse);
      contacts+=beacon(vec2(.059,.113),position,fract(pulse+.16));
      contacts+=beacon(vec2(1.272,.332),position,fract(pulse+.34));
      earth+=accent*(max(meridian,parallel)*.12+scan*.23+contacts*.69)*scanVisibility;
    }
    color+=earth*inside*coreReveal;
  }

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
  color+=moon(p,sunlight,time,reveal);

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
  color+=microphoneWaves(frame)*(1.-inside);
  float globe=smoothstep(3.61,4.56,bootTime);
  float split=smoothstep(7.55,8.9,bootTime)*(1.-smoothstep(9.36,10.65,bootTime));
  if(globe<1.) color=mix(tunnel(frame,bootTime),color,globe);
  if(split>.001) color=mix(color,separatedDiscs(p,split,bootTime),min(1.,split*1.45));
  float docking=bootTime-10.55;
  if(docking>0. && docking<1.25) {
    float shock=exp(-pow((r-(.56+docking*1.30))*40.,2.))*exp(-docking*2.9);
    float beam=exp(-abs(frame.y+.16)*23.)*exp(-abs(frame.x)*.45)*exp(-docking*8.);
    color+=accent*(shock*.64+beam*.21);
  }
  float alpha=clamp(max(max(color.r,color.g),color.b)*1.7+inside*coreReveal*globe*(1.-split),0.,1.);
  gl_FragColor=vec4(clamp(color/max(alpha,.001),0.,1.),alpha);
}
`
