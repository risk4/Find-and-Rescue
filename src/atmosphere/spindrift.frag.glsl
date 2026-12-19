uniform sampler2D uSpray;
varying vec4 vColor;
varying vec3 vRotate;
void main() {
  vec2 p = vec2(gl_PointCoord.x,1.-gl_PointCoord.y)-.5;
  #ifdef PLUME
    vec2 uv = mat2(vRotate.x,vRotate.y,-vRotate.y,vRotate.x)*vec2(p.x*vRotate.z,p.y)+.5;
    float mask = texture2D(uSpray,uv,-.65).r;
    mask *= .29 + 4.21*mask;
    float a = min(.88,vColor.a * mask * .39 * (1.-smoothstep(.39,.5,length(p))));
  #else
    float a = vColor.a * (1.-smoothstep(.04,.245,dot(p,p)));
  #endif
  gl_FragColor = vec4(vColor.rgb,a);
}
