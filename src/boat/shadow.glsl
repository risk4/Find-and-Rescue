uniform sampler2D portDepth, stbdDepth, skyDepth;
uniform mat4 portMatrix, stbdMatrix, skyMatrix;
float shadowMap(sampler2D field, mat4 transform, vec3 p, float bias, float spacing) {
  vec4 projected=transform*vec4(p,1.);
  if(projected.w<=0.)return 0.;
  vec3 q=.5*projected.xyz/projected.w+.5;
  float edge=max(abs(q.x-.5),abs(q.y-.5));
  if(edge>.5||q.z>1.||q.z<0.)return 0.;
  float n=q.z-bias;
  float sum=0.;
  for (int i=-1;i<=1;i++)
    for(int j=-1;j<=1;j++){
      vec2 dp=vec2(float(i),float(j))*spacing;
      sum+=smoothstep(n-.00035,n+.00035,texture2D(field,q.xy+dp).r);
    }
  return sum/9.*(1.-smoothstep(.44,.50,edge));
}
