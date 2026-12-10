/** Adaptive sign predicates for retained Float32 projected coordinates. */
export const floatOrientation = `
vec2 sumPair(float a,float b) {
  float sum=a+b,virtualB=sum-a;
  return vec2(sum,(a-(sum-virtualB))+(b-virtualB));
}
vec2 addPair(vec2 a,vec2 b) {
  vec2 sum=sumPair(a.x,b.x);
  return sumPair(sum.x,sum.y+a.y+b.y);
}
vec2 productPair(float a,float b) {
  float product=a*b;
  // Split by mantissa bits, without a large multiply that can overflow.
  float ah=uintBitsToFloat(floatBitsToUint(a)&0xfffff000u),al=a-ah;
  float bh=uintBitsToFloat(floatBitsToUint(b)&0xfffff000u),bl=b-bh;
  float error=((ah*bh-product)+ah*bl+al*bh)+al*bl;
  return vec2(product,error);
}
vec2 multiplyPair(vec2 a,vec2 b) {
  vec2 product=productPair(a.x,b.x);
  return sumPair(product.x,product.y+a.x*b.y+a.y*b.x+a.y*b.y);
}
float signPair(vec2 value) { return value.x!=0.0 ? sign(value.x) : sign(value.y); }
vec2 orientationValue(vec2 a,vec2 b,vec2 c) {
  if(all(equal(c,a)) || all(equal(c,b))) return vec2(0.0);
  vec2 ux=sumPair(b.x,-a.x),uy=sumPair(b.y,-a.y);
  vec2 vx=sumPair(c.x,-a.x),vy=sumPair(c.y,-a.y);
  return addPair(multiplyPair(ux,vy),-multiplyPair(uy,vx));
}
float orientationSign(vec2 a,vec2 b,vec2 c) {
  if(all(equal(c,a)) || all(equal(c,b))) return 0.0;
  vec2 u=b-a,v=c-a;
  float determinant=u.x*v.y-u.y*v.x;
  float bound=0.00000762939453125*(abs(u.x*v.y)+abs(u.y*v.x));
  if(abs(determinant)>bound) return sign(determinant);
  return signPair(orientationValue(a,b,c));
}
float segmentSide(vec2 a,vec2 b,vec4 segment,vec2 point) {
  float start=orientationSign(a,b,segment.xy),finish=orientationSign(a,b,segment.zw);
  // Boundary pieces are open intervals: if the source endpoints have the same
  // side (or one is on the line), every interior point has that same side.
  if(start==finish || start==0.0 || finish==0.0) return start!=0.0 ? start : finish;
  vec2 delta=segment.zw-segment.xy;
  float t=abs(delta.x)>abs(delta.y) ? (point.x-segment.x)/delta.x : (point.y-segment.y)/delta.y;
  vec2 from=orientationValue(a,b,segment.xy),to=orientationValue(a,b,segment.zw);
  return signPair(addPair(multiplyPair(from,vec2(1.0-t,0.0)),multiplyPair(to,vec2(t,0.0))));
}
float depthSign(vec3 plane,vec2 point) {
  vec2 value=addPair(productPair(plane.x,point.x),productPair(plane.y,point.y));
  return signPair(addPair(value,vec2(plane.z,0.0)));
}
`
