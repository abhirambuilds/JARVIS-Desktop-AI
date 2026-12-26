import math, random
from pathlib import Path
random.seed(42)
s=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 460" role="img" aria-label="JARVIS orbital visualization">',
'<defs><radialGradient id="bg"><stop stop-color="#12344a"/><stop offset="1" stop-color="#080f19"/></radialGradient><linearGradient id="line"><stop stop-color="#367bff"/><stop offset=".5" stop-color="#66f5ee"/><stop offset="1" stop-color="#3098ff"/></linearGradient><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#26435b" stroke-opacity=".35"/></pattern></defs>',
'<rect width="1200" height="460" rx="20" fill="url(#bg)"/><rect width="1200" height="460" rx="20" fill="url(#grid)"/>']
for r in (130,150,173):
 s.append(f'<circle cx="880" cy="230" r="{r}" fill="none" stroke="#49768a" stroke-opacity=".45" stroke-dasharray="3 8"/>')
for j in range(68):
 pts=[]
 for i in range(301):
  a=i*2*math.pi/300; b=j*2*math.pi/68
  r=107+22*math.cos(3*a+b)+13*math.sin(5*a-b)
  x=r*math.cos(a)*1.23; y=r*math.sin(a)*.83+18*math.sin(b+a*2)
  pts.append(f'{880+x*.96-y*.28:.1f},{230+x*.28+y*.96:.1f}')
 s.append('<polyline points="'+' '.join(pts)+'" fill="none" stroke="url(#line)" stroke-width=".8" opacity=".55"/>')
for i in range(900):
 a=random.random()*math.tau;r=random.gauss(125,25)
 x=880+1.24*r*math.cos(a);y=230+.92*r*math.sin(a)
 s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{random.uniform(.35,1.1):.1f}" fill="{random.choice(["#4ce9dd","#438aff","#ffac62"])}" opacity=".55"/>')
s.extend(['<g font-family="Segoe UI,Arial,sans-serif"><text x="65" y="106" fill="#64e9e5" font-size="15" letter-spacing="5">WINDOWS  /  AI SYSTEMS</text>',
'<text x="60" y="225" fill="#f1f8ff" font-size="92" font-weight="700" letter-spacing="12">JARVIS</text>',
'<text x="65" y="270" fill="#a9bed0" font-size="24">Multimodal desktop intelligence</text>',
'<path d="M65 307H540" stroke="#365366"/><text x="65" y="347" fill="#5fe5dd" font-size="15" letter-spacing="3">PHASE 01  /  PERFORMANCE LAB</text></g></svg>'])
Path('docs/assets/hero.svg').write_text(''.join(s),encoding='utf-8')
