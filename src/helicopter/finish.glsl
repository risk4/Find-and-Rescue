uniform sampler2D uSteel;
varying vec3 vTint, vFinish, vNormal, vWorld, vLocal, vAxis;

// Microfacet lobe with Schlick Fresnel, as used for the boat.
vec3 coat(vec3 n, vec3 v, vec3 l, vec3 base, vec3 f0, float rough) {
  vec3 h = normalize(l+v);
  float nl = sat(dot(n,l));
  float nv = max(.02,dot(v,n));
  float nh = sat(dot(n,h));
  float a2 = sq(rough*rough);
  float D = a2 / (3.14159 * sq((nh*a2-nh)*nh+1.0) + .000002);
  float gv = nl*sqrt(nv*nv*(1.-a2)+a2);
  float gl = nv*sqrt(nl*nl*(1.-a2)+a2);
  vec3 F = mix(f0,vec3(1.),fifth(1.-sat(dot(h,l))));
  vec3 spec = F*(.5*D)/(gv+gl+.0001);
  return (base * .66 + spec / (1. + spec*.46)) * nl;
}
// A landing lamp under the belly, shining on skids, cable and basket.
vec3 lampLight(vec3 src, vec3 n, vec3 eye, vec3 base, vec3 f0, float r) {
  vec3 delta = src - vWorld;
  vec3 dir = normalize(delta);
  float spot = .17 + .83*smoothstep(-.55,.6,dir.y);
  return incandescent * (6.2*spot / (.8+dot(delta,delta))) * coat(n,eye,dir,base,f0,r);
}
void main() {
  vec3 axis = abs(normalize(vAxis));
  vec2 uv = axis.x>axis.z ? vLocal.zy : vLocal.xy;
  if (axis.y>.67) uv = vLocal.xz;
  float patina = texture2D(uSteel,uv*.355).r;
  float bead = texture2D(uSteel,uv*1.33).r;
  float drips = texture2D(uSteel,uv*vec2(.68,.272)).r;
  float run = smoothstep(.51,.74,drips);
  float weathering = sat((.69-patina)*5. + (.64-bead)*1.4);
  float rough = clamp(vFinish.x*.74 + weathering*.14 + (bead-.62)*.36, .13,.9);
  float metal = vFinish.y;
  float lit = vFinish.z;
  vec3 n = normalize(vNormal);
  vec3 view = normalize(cameraPosition-vWorld);
  // Wet relief from screen derivatives.
  vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
  vec3 r1 = cross(dy,n), r2 = cross(n,dx);
  float det = dot(dx,r1);
  float relief = .03*patina + .012*bead + .09*drips;
  vec3 perturb = (dFdx(relief)*r1 + dFdy(relief)*r2) / max(.0000001,abs(det));
  n = normalize(n - sign(det)*clamp(perturb,vec3(-.16),vec3(.16)));
  float edge = fifth(1.-sat(dot(n,view)));
  vec3 base = vTint * (.46 + patina*.95) * (.8+.24*run) * (1.-weathering*.5);
  vec3 f0 = mix(vec3(.045),base*.77,metal);
  vec3 diff = base*(1.-metal*.76);
  vec3 reflectRay = reflect(-view,n);
  vec3 env = vec3(.014,.024,.043) + smoothstep(-.23,.55,reflectRay.y) * vec3(.118,.167,.216);
  env += vec3(.071,.138,.204)*exp(-16.*sq(reflectRay.y-.09))*(.55+metal);
  env += glint(reflectRay,uLight,10.)*vec3(.44,.54,.68);
  float ambient = .2+.8*sat(n.y*.52+.52);
  vec3 color = diff*vec3(.272,.361,.494)*ambient*.86;
  color += env*mix(f0,vec3(.91),edge)*(1.-rough*.44)*.62;
  color += vec3(.84,1.,1.33)*coat(n,view,uLight,diff,f0,max(rough,.33))*.75;
  color += uFlash * whiteFlash * (diff*ambient*.65 +
    1.95*coat(n,view,uBolt,diff,f0,max(rough,.25)) + env*.28);
  color += lampLight(uDeckL,n,view,diff,f0,rough) * .7;
  color += lampLight(uDeckR,n,view,diff,f0,rough) * .7;
  vec3 spill = vWorld-uCabin;
  color += incandescent*(.39*diff+.019*edge) * exp(-.74*dot(spill,spill));
  vec3 src = normalize(uSearch-vWorld);
  color += searchColor * (2.21*searchlight(vWorld)) * coat(n,view,src,diff,f0,rough);
  if (lit < -.001) {
    // Glazing: dark mirror with a faint instrument glow behind the rain.
    float drops = texture2D(uSteel,uv*vec2(.73,.92)+vec2(0.,uTime*.03)).r;
    float rivulet = smoothstep(.647,.695,drops-.11*(drips-.646));
    float grime = texture2D(uSteel,uv*1.075).r;
    color *= .52;
    color += vec3(1.,.42,.12)*pow(-lit,1.6)*(1.-edge)*1.25*(.5+grime*.7);
    color += (vec3(.23,.31,.391)+uFlash)*rivulet*.3;
    color += env*(.4+edge*.8);
  }
  if (lit > 19.) {
    float ph = fract(uTime*.8);
    float flash = step(ph,.06) + step(.16,ph)*step(ph,.22);
    lit = mix(.5,20.,flash);
  }
  color += max(0.,lit)*vTint;
  gl_FragColor = vec4(air(color,-view,length(cameraPosition-vWorld)),1.);
}
