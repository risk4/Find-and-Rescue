uniform sampler2D uFoam,uSteel;
uniform float uTime;
varying vec2 vUv;
varying vec3 vPoint;
varying float vPart;

void main() {
  vec3 p=vPoint;
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  float r=length(p.xz);
  float t=uTime;
  float f=fract(vPart);
  float part=floor(vPart);
  vec2 uv=mix(vec2(p.x+p.z,p.y),p.xz,abs(n.y));
  float granite=texture2D(uSteel,uv*.043+f).r;
  float fracture=texture2D(uFoam,uv*.038+f).r;
  float corrosion=texture2D(uFoam,uv*.18-f).r;
  float vein=texture2D(uFoam,p.xz*.034+vec2(.12,-.085)*t+.029*fracture).r;
  float grain=.21+.84*granite+.56*fracture+.32*corrosion;
  vec2 d=min(vUv,1.-vUv);
  float edge=1.-smoothstep(.0,.058,min(d.x,d.y));
  float relief=smoothstep(.006,.025,abs(d.x-.14));
  float glyph=step(.49,fract(vUv.y*13.+f*12.))*step(.24,d.y)*step(.4,d.x);
  vec3 light = vec3(21.,22.,-33.) - p;
  vec3 axis=normalize(light);
  float cone = exp(-dot(light.xz,light.xz)*.00044);
  float caustic = texture2D(uFoam,p.xz*.008+vec2(.27,-.16)+.014*t).r;
  float key=max(0.,dot(n,axis));
  float exposed=smoothstep(-19.,4.,p.y);
  float inner=smoothstep(16.,34.,r);
  float lit=.037+.93*key+.31*edge+.22*vein;
  float trim=(1.-relief)*.34+glyph*.51;
  float special=step(2.5,part)*(1.-step(3.5,part));
  float stone=grain*lit*(.57+1.6*f)*(.34+.68*inner);
  stone*=1.-trim*special*.76;
  vec3 color=stone*vec3(.028,.103,.14);
  color+=vec3(.048,.29,.34)*vein*vein*(.39+key)*(.38+.86*exposed);
  color+=vec3(.027,.15,.16)*edge*corrosion;
  color+=vec3(.18,.84,.79)*trim*special*(.29+fracture*.54);
  if (part==2.) color=vec3(.067,.376,.39)*(.62+fracture);
  if (part>3.5) {
    color=vec3(.021,.047,.069)*grain*(.11+.86*key)*(.34+.91*vein);
  }
  float depth=max(0.,-p.y);
  float absorb=exp(-depth*.038)*(.51+.72*exposed);
  float fade=exp(-max(0.,r-49.)*.016);
  vec3 fog=vec3(.001,.023,.039)*(.18+.82*inner);
  float beam = .24+cone*(.68+.92*caustic)+.34*caustic+.18*vein;
  vec3 dust = vec3(.019,.068,.082)*cone*caustic;
  color=(color*beam*absorb+ dust*(.39+vein))*fade+fog*(.41+vein*.37)*(1.-.66*exposed);
  color*=.53+.47*smoothstep(12.,26.,r);
  // Extinction in the intervening water column. Falling silt cuts broad
  // moving shafts into the grazing light well above the seabed.
  vec2 uvLight=p.xz*.0065+vec2(.003,-.004)*t;
  float column = texture2D(uFoam,uvLight+vec2(.017,.051)*p.y*.037).r;
  float plume = texture2D(uFoam,uvLight*.47+.42).r;
  vec3 veil=vec3(.001,.0093,.020)*(.21+.74*column+.28*plume)*(.19+.87*inner);
  color = (color*vec3(.48,.72,.84)*(.76+column*.51+plume*.25)+veil)*(.49+.61*fade);
  color *= .14+.86*smoothstep(-94.,-26.,p.y);
  gl_FragColor=vec4(color,1.-smoothstep(69.,135.,r));
}
