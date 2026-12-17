/** Adaptive orientation with an integer fallback independent of GPU contraction. */
export const storageOrientation = `
fn orientComponent(value:f32)->vec3i {
  let bits=bitcast<u32>(value);let exponent=(bits>>23u)&255u;
  return vec3i(i32((bits&8388607u)|select(8388608u,0u,exponent==0u)),
    select(i32(exponent)-150,-149,exponent==0u),i32(bits>>31u));
}
fn orientProduct(a:u32,b:u32)->vec2u {
  let low=(a&65535u)*(b&65535u);
  let middle=(a>>16u)*(b&65535u)+(a&65535u)*(b>>16u);
  let result=low+(middle<<16u);
  return vec2u(result,(a>>16u)*(b>>16u)+(middle>>16u)+select(0u,1u,result<low));
}
fn orientAdd(words:ptr<function,array<u32,18>>,start:u32,value:u32) {
  var carry=value;var index=start;
  while(carry!=0u && index<18u) {
    let previous=(*words)[index];let sum=previous+carry;
    (*words)[index]=sum;carry=select(0u,1u,sum<previous);index+=1u;
  }
}
fn orientAccumulate(products:array<vec4u,6>,minimum:i32,maximum:i32)->f32 {
  var positive:array<u32,18>;var negative:array<u32,18>;
  for(var i=0u;i<6u;i+=1u) {
    let product=products[i];if(all(product.xy==vec2u(0u))) {continue;}
    let shift=u32(bitcast<i32>(product.z)-minimum);let index=shift>>5u;let offset=shift&31u;
    var words=vec3u(product.xy,0u);
    if(offset!=0u) {words=vec3u(product.x<<offset,(product.y<<offset)|(product.x>>(32u-offset)),product.y>>(32u-offset));}
    for(var j=0u;j<3u;j+=1u) {
      if(product.w==0u) {orientAdd(&positive,index+j,words[j]);}
      else {orientAdd(&negative,index+j,words[j]);}
    }
  }
  let length=u32((maximum-minimum+82)/32);var sign=0u;var found=false;
  for(var j=length;j>0u;j-=1u) {
    let i=j-1u;if(positive[i]!=negative[i]) {sign=select(0u,2147483648u,positive[i]<negative[i]);found=true;break;}
  }
  if(!found) {return 0.0;}
  var magnitude:array<u32,18>;var borrow=0u;var last=0u;
  for(var i=0u;i<length;i+=1u) {
    let left=select(positive[i],negative[i],sign!=0u);let right=select(negative[i],positive[i],sign!=0u);
    let difference=left-right;let result=difference-borrow;
    borrow=select(0u,1u,left<right || difference<borrow);magnitude[i]=result;
    if(result!=0u) {last=i;}
  }
  let highest=i32(last*32u+31u-countLeadingZeros(magnitude[last]));
  let exponent=minimum+highest;if(exponent>127) {return bitcast<f32>(sign|2139095040u);}
  let shift=max(highest-23,-149-minimum);var mantissa=0u;
  if(shift<0) {mantissa=magnitude[0]<<u32(-shift);}
  else {
    let index=u32(shift)>>5u;let offset=u32(shift)&31u;
    if(index<18u) {mantissa=magnitude[index]>>offset;}
    if(offset!=0u && index+1u<18u) {mantissa|=magnitude[index+1u]<<(32u-offset);}
    if(shift>0) {
      let guardPosition=u32(shift-1);let guardIndex=guardPosition>>5u;let guardOffset=guardPosition&31u;
      var guard=false;var sticky=false;
      if(guardIndex<18u) {guard=((magnitude[guardIndex]>>guardOffset)&1u)!=0u;sticky=(magnitude[guardIndex]&((1u<<guardOffset)-1u))!=0u;}
      for(var i=0u;i<min(guardIndex,18u);i+=1u) {sticky=sticky || magnitude[i]!=0u;}
      if(guard && (sticky || (mantissa&1u)!=0u)) {mantissa+=1u;}
    }
  }
  if(exponent< -126) {return bitcast<f32>(sign|mantissa);}
  // Mantissa overflow carries directly into the encoded exponent.
  return bitcast<f32>(sign|(u32(exponent+126)*8388608u+mantissa));
}
fn exactOrientation(a:vec2f,b:vec2f,c:vec2f)->f32 {
  let coordinates=array<vec2f,6>(vec2f(a.x,b.y),vec2f(b.x,c.y),vec2f(c.x,a.y),
    vec2f(a.y,b.x),vec2f(b.y,c.x),vec2f(c.y,a.x));
  var products:array<vec4u,6>;var minimum=2147483647;var maximum=-2147483647;
  for(var i=0u;i<6u;i+=1u) {
    let left=orientComponent(coordinates[i].x);let right=orientComponent(coordinates[i].y);
    let product=orientProduct(u32(left.x),u32(right.x));let exponent=left.y+right.y;
    products[i]=vec4u(product,bitcast<u32>(exponent),u32(left.z^right.z)^select(0u,1u,i>=3u));
    if(any(product!=vec2u(0u))) {minimum=min(minimum,exponent);maximum=max(maximum,exponent);}
  }
  if(minimum==2147483647) {return 0.0;}
  return orientAccumulate(products,minimum,maximum);
}

// Only use floating-point differences when the nonzero input exponents
// are in [-40, 40]. Their smallest spacing is 2^-63, so products cannot
// flush below 2^-126 and the largest product cannot overflow. Inspect bits
// before equality tests, ordering or negation can discard a subnormal.
fn safeOrientationInput(point:vec2f)->bool {
  let magnitude=bitcast<vec2u>(point)&vec2u(0x7fffffffu);
  let exponent=magnitude>>vec2u(23u);
  return all(((magnitude==vec2u(0u)) | (exponent>=vec2u(87u))) & (exponent<=vec2u(167u)));
}
fn oriented(a:vec2f,b:vec2f,c:vec2f)->f32 {
  if(all(c==a) || all(c==b)) {return 0.0;}
  let u=b-a;let v=c-a;let determinant=u.x*v.y-u.y*v.x;
  // The returned magnitude is used for intersections, not only its sign.
  let bound=0.125*(abs(u.x*v.y)+abs(u.y*v.x));
  if(abs(determinant)>bound) {return determinant;}
  return exactOrientation(a,b,c);
}
fn orientationSign(a:vec2f,b:vec2f,c:vec2f)->f32 {
  if(!safeOrientationInput(a) || !safeOrientationInput(b) || !safeOrientationInput(c)) {return exactOrientation(a,b,c);}
  if(all(c==a) || all(c==b)) {return 0.0;}
  let u=b-a;let v=c-a;let determinant=u.x*v.y-u.y*v.x;
  let bound=0.00000762939453125*(abs(u.x*v.y)+abs(u.y*v.x));
  if(abs(determinant)>bound) {return determinant;}
  return exactOrientation(a,b,c);
}
fn orientation(a:vec2f,b:vec2f,c:vec2f)->f32 {
  if(!safeOrientationInput(a) || !safeOrientationInput(b) || !safeOrientationInput(c)) {return exactOrientation(a,b,c);}
  if(a.x>b.x || (a.x==b.x && a.y>b.y)) {return -oriented(b,a,c);}
  return oriented(a,b,c);
}
`
