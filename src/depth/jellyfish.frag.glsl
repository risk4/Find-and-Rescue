varying vec2 vUv;
varying vec3 vGlow;
varying float vPart;
void main() {
  float r=vUv.x;
  float theta = vUv.y*6.2831853;
  vec3 fire=mix(vec3(1.,.119,.046),vec3(1.,.506,.128),vGlow.y);
  float light;
  if (vPart < .5) {
    float scallop = exp(-pow(abs(r-.84-.034*cos(theta*10.))*14.,2.));
    float radial = pow(.5+.5*cos(theta*20.+.32*sin(r*12.)),8.);
    float lobes = exp(-pow(abs(r-.24-.127*sin(theta*4.))*20.,2.));
    light=.129+.21*(1.-r)+.92*scallop+.57*lobes+.35*radial*r;
    fire=mix(fire,vec3(1.,.65,.29),lobes*.56+.36*scallop);
  } else {
    light = (vPart < 1.5 ? .39+.21*sin(r*32.) : .68)*(1.-r*r);
  }
  gl_FragColor=vec4(fire*light*vGlow.x*(.78+.44*vGlow.z),1.);
}
