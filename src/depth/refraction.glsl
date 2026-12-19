uniform vec3 uHull;

// Find the apparent depth through a mean air/water interface. For a point
// D metres below the sea, Snell's law gives d = D * tan(thetaWater) /
// tan(thetaAir). Solve for d at fixed horizontal range with four Newton
// steps. The live small-wave normal then perturbs the ray in the ocean pass.
vec4 projectBelow(vec3 local) {
  vec3 p=(modelMatrix*vec4(local,1.)).xyz;
  float plane = min(cameraPosition.y-1.,uHull.y*.53);
  float h=cameraPosition.y-plane;
  float depth=max(.001,plane-p.y);
  vec2 horizontal=p.xz-cameraPosition.xz;
  float k=(1.-.75*.75)*dot(horizontal,horizontal);
  float apparent=.75*depth;
  for (int i=0; i<4; i++) {
    float a=h+apparent;
    float den=1./(a*a+k);
    float q=.75*depth*sqrt(den);
    apparent=clamp(apparent-(apparent-q*a)/max(.07,1.-q*k*den),0.,depth);
  }
  p.y=plane-apparent;
  return projectionMatrix*viewMatrix*vec4(p,1.);
}
