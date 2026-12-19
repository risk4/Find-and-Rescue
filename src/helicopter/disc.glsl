// The blur of a spinning rotor: a faint ring that is brightest near the tips.
varying vec3 vWorld;
varying vec2 vRadial;
uniform float uSpin;
void main() {
  float r = length(vRadial);
  float alpha = uSpin*(.04+.16*smoothstep(.12,.9,r))*(1.-smoothstep(.95,1.,r));
  vec3 view = normalize(cameraPosition-vWorld);
  vec3 color = vec3(.09,.115,.15) + uFlash*whiteFlash*.35;
  color += vec3(.2,.26,.34)*pow(1.-abs(view.y),2.)*.35;
  gl_FragColor = vec4(air(color,-view,length(cameraPosition-vWorld)),alpha);
}
