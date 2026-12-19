uniform sampler2D uFoam, uSteel;
uniform float uTime;
uniform float uFlash;
varying vec3 vSkin, vNormalEye, vEye;
varying vec2 vUv;
varying float vPart;
float square(float x) {return x*x;}
float spots(vec2 uv) {
  vec2 cell = floor(uv);
  vec2 seed = fract(sin(vec2(dot(cell,vec2(127.1,311.7)), dot(cell,vec2(269.5,183.3))))*43758.545);
  vec2 q = fract(uv)-.21-.58*seed;
  return smoothstep(.48,.99,seed.x) * exp(-dot(q,q)*61.);
}
void main() {
  vec3 p=vSkin;
  float t=uTime;
  float fin = step(.5,vPart);
  vec2 skinUV=mix(vec2(p.x,25.*vUv.y),p.xz,fin);
  float n=texture2D(uSteel,skinUV*vec2(.046,.087)).r;
  float grain=texture2D(uFoam,skinUV*vec2(.091,.147)).r;
  float tiny=texture2D(uFoam,skinUV*vec2(.45,.67)+grain*.012).r;
  vec3 normal=normalize(vNormalEye);
  float rim = pow(max(0.,1.-abs(dot(normal,normalize(vEye)))),2.13);
  float back = 1.-smoothstep(.037,.219,abs(vUv.y-.5));
  float jaw = smoothstep(11.,18.,p.x);
  float pleats = (.5+.5*cos(235.*vUv.y + p.x*.26))*smoothstep(.207,.38,abs(vUv.y-.5))*smoothstep(-3.,14.,p.x);
  float rostrum = exp(-square((abs(vUv.y-.5)-.24+.0018*(p.x-16.))/.016))*jaw;
  float ribs = .5+.5*cos(55.*vUv.x+sin(p.z*.5));
  float edge = mix(rim+.29*rostrum,.22+.23*ribs+rim,fin);
  float shine = .67+.28*sin(t*.82+p.x*.19+p.z*.23);
  float skin = .51+.54*grain+.28*tiny+.42*n;
  vec3 blue = vec3(.002,.027,.053)*skin*(1.03-.89*back);
  vec3 luminous=vec3(.023,.48,1.);
  float seeds = spots(skinUV*1.38)+.45*spots(skinUV*2.71);
  float specks = seeds * smoothstep(.09,.63,grain+.37*n) * (.54+shine);
  float streak = exp(-square((abs(vUv.y-.5)-.175-.042*sin(p.x*.23))/.079));
  float mantle = .18+.82*smoothstep(.0,.85,.59*grain+.49*n+.3*tiny);
  float veins = smoothstep(.38,.83,grain*1.15+.27*n+.31*tiny);
  float flank = (1.-fin)*(.52*streak*mantle+.068*pleats)*(.32+.92*veins);
  float luminousEdge = (.33+.7*shine)*edge*(.57+mantle);
  blue += luminous*(.015*skin + flank + luminousEdge + 1.45*specks);
  blue += vec3(.15,.7,.93)*pow(max(.0,grain+.33*tiny-.34),2.)*(1.36*streak+1.5*fin+.26);
  blue *= .46+.59*smoothstep(-3.4,3.2,p.y+.92*grain)+.23*shine;
  if(vPart>3.5) blue = vec3(.29,1.3,2.2);
  gl_FragColor=vec4(blue*(.91+.25*shine+.135*uFlash),1.);
}
