attribute float part;
uniform float uTime;
varying vec3 vSkin, vNormalEye, vEye;
varying vec2 vUv;
varying float vPart;
void main() {
  float t = uTime;
  vec3 p = position;
  float pendulum = t*.91 + .104*max(p.x,-21.);
  float tail = smoothstep(0.,29.,8.-p.x);
  float roll = .108*sin(.77*t+1.8);
  p.y += sin(pendulum)*tail*4.3 + .55*sin(t*.86) + roll*p.z;
  p.x += tail*tail*(.69-.62*cos(2.*pendulum));
  p.z += tail*1.86*sin(.83*t+position.x*.093);
  if (part > 1.5 && part < 2.5) {
    p.y += 1.96*uv.x*sin(t*.74-1.53*uv.x+sign(p.z)*.5);
    p.x += uv.x*1.46*cos(t*.96+sign(p.z));
  }
  vec4 eye = modelViewMatrix*vec4(p,1.);
  vEye = -eye.xyz;
  vSkin = position;
  vPart = part;
  vUv = uv;
  vNormalEye = normalMatrix*normal;
  gl_Position = projectBelow(p);
}
