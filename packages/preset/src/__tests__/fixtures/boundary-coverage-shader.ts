import { hierarchyCoverageFragment } from './visibility-hierarchy-shader.js'
import { floatOrientation } from './float-orientation-shader.js'

const functions = `
${floatOrientation}
int total;
int pixelFaces[128];
vec4 boundaries[128];
ivec3 owners[128];
ivec2 activeDepthPair=ivec2(-1);
int ownershipFailures=0;
bool activeSourceEdge=false;
vec4 sourceEdge;
int boundaryCount=0;
float cross2(vec2 a, vec2 b) { return a.x*b.y-a.y*b.x; }
bool separated(vec2 p[3],vec2 q[3]) {
  for(int edge=0;edge<3;edge++) {
    vec2 a=p[edge],b=p[(edge+1)%3]; float maximum=-1e30;
    for(int vertex=0;vertex<3;vertex++) {
      vec2 v=q[vertex];
      float side=all(equal(v,a)) || all(equal(v,b)) ? 0.0 : cross2(b-a,v-a);
      maximum=max(maximum,side);
    }
    if(maximum<=0.0) return true;
  }
  return false;
}
float errorAt(vec3 plane,vec2 point) { return 0.00000762939453125*dot(abs(plane),vec3(abs(point),1.0)); }
bool clipSegment(inout vec2 a,inout vec2 b,vec3 plane) {
  float start=dot(plane,vec3(a,1.0)),finish=dot(plane,vec3(b,1.0));
  if(start<0.0 && finish<0.0) return false;
  if(start<0.0) a=mix(a,b,start/(start-finish));
  else if(finish<0.0) b=mix(a,b,start/(start-finish));
  return any(notEqual(a,b));
}
bool clipPixel(inout vec2 a,inout vec2 b) {
  return clipSegment(a,b,vec3(1,0,0)) && clipSegment(a,b,vec3(-1,0,1)) && clipSegment(a,b,vec3(0,1,0)) && clipSegment(a,b,vec3(0,-1,1));
}
void addBoundary(vec2 a,vec2 b,int owner,int edge,int second) {
  if(!clipPixel(a,b)) return;
  if(boundaryCount>=128) { failed=true; return; }
  owners[boundaryCount]=ivec3(owner,edge,second);
  boundaries[boundaryCount++]=vec4(a,b);
}
bool insideSide(vec3 plane,vec2 point,vec2 normal,float sign) {
  float value=dot(plane,vec3(point,1.0));
  return abs(value)>errorAt(plane,point) ? value>0.0 : sign*dot(plane.xy,normal)>=0.0;
}
bool edgeInside(vec2 a,vec2 b,vec2 point,vec2 normal,float sign) {
  bool original=activeSourceEdge && ((all(equal(a,sourceEdge.xy)) && all(equal(b,sourceEdge.zw))) || (all(equal(a,sourceEdge.zw)) && all(equal(b,sourceEdge.xy))));
  vec3 plane=edgePlane(a,b);
  float side=original ? 0.0 : (activeSourceEdge ? segmentSide(a,b,sourceEdge,point) : orientationSign(a,b,point));
  return side!=0.0 ? side>0.0 : sign*dot(plane.xy,normal)>=0.0;
}
vec3 sideColor(vec2 point,vec2 normal,float sign) {
  if(!insideSide(vec3(1,0,0),point,normal,sign) || !insideSide(vec3(-1,0,1),point,normal,sign) || !insideSide(vec3(0,1,0),point,normal,sign) || !insideSide(vec3(0,-1,1),point,normal,sign)) return background;
  int winner=-1,winnerIndex=-1; vec3 winnerDepth=vec3(0.0),result=background;
  for(int i=0;i<total;i++) {
    vec2 p[3]; vec3 depth,color; face(pixelFaces[i],p,depth,color);
    bool inside=true;
    // A depth-order boundary is clipped to both owning faces. Infinitesimal
    // sides remain inside them; rounded pixel points must not invent a hole.
    if(i!=activeDepthPair.x && i!=activeDepthPair.y) {
      for(int e=0;e<3;e++) if(!edgeInside(p[e],p[(e+1)%3],point,normal,sign)) inside=false;
    }
    if(!inside) continue;
    vec3 difference=depth-winnerDepth;
    float z=depthSign(difference,point),derivative=sign*dot(difference.xy,normal);
    bool onDepthBoundary=(i==activeDepthPair.x && winnerIndex==activeDepthPair.y) || (i==activeDepthPair.y && winnerIndex==activeDepthPair.x);
    if(onDepthBoundary) z=0.0;
    if(winner<0 || z < 0.0 || (z==0.0 && (derivative<0.0 || (derivative==0.0 && pixelFaces[i]<winner)))) {
      winner=pixelFaces[i]; winnerIndex=i; winnerDepth=depth; result=color;
    }
  }
  return result;
}
`

const resolve = `
  addBoundary(vec2(0,0),vec2(1,0),-1,0,-1); addBoundary(vec2(1,0),vec2(1,1),-1,1,-1);
  addBoundary(vec2(1,1),vec2(0,1),-1,2,-1); addBoundary(vec2(0,1),vec2(0,0),-1,3,-1);
  for(int i=0;i<total;i++) {
    vec2 p[3]; vec3 depth,color; face(pixelFaces[i],p,depth,color);
    for(int e=0;e<3;e++) addBoundary(p[e],p[(e+1)%3],i,e,-1);
    for(int j=0;j<i;j++) {
      vec2 q[3]; vec3 otherDepth,otherColor; face(pixelFaces[j],q,otherDepth,otherColor);
      if(separated(p,q) || separated(q,p)) continue;
      vec3 difference=depth-otherDepth;
      if(difference.z+min(0.0,difference.x)+min(0.0,difference.y)>0.0 || difference.z+max(0.0,difference.x)+max(0.0,difference.y)<0.0 || all(equal(difference.xy,vec2(0.0)))) continue;
      vec2 a,b;
      if(abs(difference.x)<abs(difference.y)) { a=vec2(0,-difference.z/difference.y); b=vec2(1,-(difference.x+difference.z)/difference.y); }
      else { a=vec2(-difference.z/difference.x,0); b=vec2(-(difference.y+difference.z)/difference.x,1); }
      bool admitted=clipPixel(a,b);
      for(int e=0;e<3 && admitted;e++) admitted=clipSegment(a,b,edgePlane(p[e],p[(e+1)%3])) && clipSegment(a,b,edgePlane(q[e],q[(e+1)%3]));
      if(admitted) addBoundary(a,b,-2,i,j);
    }
  }
  if(failed) { outputColor=vec4(1,0,1,-21); return; }
  vec3 result=background;
  int workCount=0;
  for(int index=0;index<boundaryCount;index++) {
    vec2 a=boundaries[index].xy,b=boundaries[index].zw,direction=b-a,normal=vec2(-direction.y,direction.x);
    activeDepthPair=owners[index].x==-2 ? owners[index].yz : ivec2(-1);
    activeSourceEdge=owners[index].x>=0;
    if(activeSourceEdge) {
      vec2 p[3];vec3 depth,color;face(pixelFaces[owners[index].x],p,depth,color);
      int e=owners[index].y;sourceEdge=vec4(p[e],p[(e+1)%3]);
    }
    vec3 boundary=edgePlane(a,b);
    float lengthSquared=dot(direction,direction);
    if(lengthSquared==0.0) continue;
    float parameters[258]; int parameterCount=2;
    parameters[0]=0.0; parameters[1]=1.0;
    for(int otherIndex=0;otherIndex<boundaryCount;otherIndex++) {
      vec2 c=boundaries[otherIndex].xy,d=boundaries[otherIndex].zw,other=d-c,offset=c-a;
      float denominator=cross2(direction,other);
      if(denominator!=0.0) {
        float t=cross2(offset,other)/denominator,numerator=cross2(offset,direction);
        float error=0.00000762939453125*(abs(offset.x*direction.y)+abs(offset.y*direction.x)+abs(direction.x*other.y)+abs(direction.y*other.x));
        if(t>0.0 && t<1.0 && numerator>=min(0.0,denominator)-error && numerator<=max(0.0,denominator)+error) parameters[parameterCount++]=t;
      } else if(abs(dot(boundary,vec3(c,1.0)))<=errorAt(boundary,c)) {
        float tc=dot(c-a,direction)/lengthSquared,td=dot(d-a,direction)/lengthSquared;
        if(tc>0.0 && tc<1.0) parameters[parameterCount++]=tc;
        if(td>0.0 && td<1.0) parameters[parameterCount++]=td;
      }
    }
    for(int i=1;i<parameterCount;i++) {
      float key=parameters[i]; int j=i;
      while(j>0 && parameters[j-1]>key) { parameters[j]=parameters[j-1]; j--; }
      parameters[j]=key;
    }
    for(int i=1;i<parameterCount;i++) {
      if(++workCount>4096) { outputColor=vec4(1,0,1,-22); return; }
      float low=parameters[i-1],high=parameters[i];
      if(high==low) continue;
      vec2 point=mix(a,b,(low+high)*0.5);
      bool duplicate=false;
      for(int previous=0;previous<index;previous++) {
        vec2 c=boundaries[previous].xy,d=boundaries[previous].zw,delta=d-c;
        float denominator=dot(delta,delta),t=dot(point-c,delta)/denominator;
        vec4 previousSource=vec4(c,d);
        if(owners[previous].x>=0) {
          vec2 p[3];vec3 depth,color;face(pixelFaces[owners[previous].x],p,depth,color);
          int e=owners[previous].y;previousSource=vec4(p[e],p[(e+1)%3]);
        }
        vec4 currentSource=activeSourceEdge ? sourceEdge : vec4(a,b);
        bool collinear=orientationSign(previousSource.xy,previousSource.zw,currentSource.xy)==0.0 && orientationSign(previousSource.xy,previousSource.zw,currentSource.zw)==0.0;
        if(collinear && t>=0.0 && t<=1.0) duplicate=true;
      }
      if(duplicate) continue;
      if(owners[index].x>=0 && any(notEqual(mix(a,b,low),mix(a,b,high)))) {
        vec2 p[3];vec3 depth,color;face(pixelFaces[owners[index].x],p,depth,color);
        int e=owners[index].y;
        vec3 plane=edgePlane(p[e],p[(e+1)%3]);
        bool ownLeft=edgeInside(p[e],p[(e+1)%3],point,normal,1.0),ownRight=edgeInside(p[e],p[(e+1)%3],point,normal,-1.0);
        if(!ownLeft || ownRight) ownershipFailures++;
      }
      vec3 left=sideColor(point,normal,1.0),right=sideColor(point,normal,-1.0);
      result+=cross2(mix(a,b,low),mix(a,b,high))*0.5*(left-right);
    }
  }
  outputColor=vec4(result,1.0+float(ownershipFailures));
}
`

const beforePartition = hierarchyCoverageFragment.slice(
  0,
  hierarchyCoverageFragment.indexOf('  // Resolve likely foreground')
)

/** Same retained hierarchy and GPU projection; only the visibility resolver differs. */
export const boundaryCoverageFragment =
  beforePartition
    .replace('void main() {', functions + '\nvoid main() {')
    .replace(
      'int work[32], count=1, visited=0, total=0;',
      'int work[32], count=1, visited=0; total=0;'
    )
    .replace('int pixelFaces[128]; work[0]=0;', 'work[0]=0;') + resolve

/** Pixel microscope: identical inputs, emitting each boundary and its contribution. */
export const boundaryDiagnosticFragment = boundaryCoverageFragment
  .replace(
    'precision highp int;',
    'precision highp int;\nuniform vec2 probePixel;'
  )
  .replaceAll('gl_FragCoord.xy', '(probePixel+vec2(0.5))')
  .replace(
    '  vec3 result=background;',
    `
  if(int(gl_FragCoord.y)>=3) {
    int index=int(gl_FragCoord.x),row=int(gl_FragCoord.y);
    if(row==3) { outputColor=vec4(index<total?float(pixelFaces[index]):-1.0,float(total),0,1); return; }
    if(index>=total) { outputColor=vec4(0); return; }
    vec2 p[3];vec3 depth,color;face(pixelFaces[index],p,depth,color);
    if(row==4) outputColor=vec4(p[0],p[1]);
    if(row==5) outputColor=vec4(p[2],depth.xy);
    if(row==6) outputColor=vec4(depth.z,color);
    return;
  }
  vec3 result=background;`
  )
  .replace(
    '  for(int index=0;index<boundaryCount;index++) {',
    `
  for(int index=0;index<boundaryCount;index++) {
    if(index!=int(gl_FragCoord.x)) continue;
    if(int(gl_FragCoord.y)==0) { outputColor=boundaries[index]; return; }
    if(int(gl_FragCoord.y)==2) { outputColor=vec4(vec2(owners[index].xy),float(boundaryCount),float(total)); return; }`
  )
  .replace(
    'outputColor=vec4(result,1.0+float(ownershipFailures));',
    'outputColor=vec4(result-background,1.0+float(ownershipFailures));'
  )
