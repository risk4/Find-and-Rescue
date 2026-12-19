attribute float part;
varying vec2 vUv;
varying vec3 vPoint;
varying float vPart;
void main() {
  vPart=part;
  vPoint=position;
  vUv=uv;
  gl_Position=projectBelow(position);
}
