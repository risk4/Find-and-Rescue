attribute float part;
uniform float uTime;
varying vec2 vUv;
varying vec3 vGlow;
varying float vPart;
void main() {
  vec3 p=position;
  vec3 origin=instanceMatrix[3].xyz;
  float seed = dot(origin,vec3(.873,2.13,.267));
  float t = uTime;
  float phase = seed+t*(1.92+.47*sin(seed));
  float beat = .5+.5*cos(phase);
  float contraction = beat*beat*beat;
  p.xz *= (1.-.28*contraction);
  if (part<.5) {
    p.y *= .94+.31*contraction;
    p.y -= .08*sin(phase-uv.x*3.1);
  } else {
    float u=uv.x;
    p.x += u*(1.56+.37*sin(phase-u*6.3)+.19*sin(seed+position.z*3.2+u*16.-t*2.37));
    p.z += u*(.61+.41*sin(phase*.68+u*8.1+position.x*1.98));
  }
  vec4 animal = instanceMatrix*vec4(p,1.);
  animal.xyz += vec3(.42*cos(t*.83+seed),.37*sin(phase-.76),.65*sin(seed+.39*t));
  float depth = smoothstep(-5.,2.4,origin.y);
  vGlow = vec3(.37+.63*depth,.5+.5*sin(seed*3.9),beat);
  vUv=uv;
  vPart=part;
  gl_Position=projectBelow(animal.xyz);
}
