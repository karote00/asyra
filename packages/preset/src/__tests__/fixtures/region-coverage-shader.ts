import { hierarchyCoverageFragment } from './visibility-hierarchy-shader.js'

const functions = `
vec2 regionVertices[96];
int vertexCount=0;
int regionLengths[16];
uvec4 regionMasks[16];
ivec4 regionStates[16];
int regionCount=0;
bool regionOverflow=false;
vec2 polygon[12];int polygonLength=0;
bool enabled(uvec4 mask,int id) { return (mask[id/32] & (1u<<uint(id%32)))!=0u; }
uvec4 exclude(uvec4 mask,int id) { mask[id/32]&=~(1u<<uint(id%32)); return mask; }
float polygonArea(vec2 p[12],int length) {
  float result=0.0;for(int i=1;i+1<length;i++) {vec2 a=p[i]-p[0],b=p[i+1]-p[0];result+=a.x*b.y-a.y*b.x;}return abs(result)*0.5;
}
vec2 interval(vec3 plane) {
  vec2 range=vec2(1e30,-1e30);
  for(int i=0;i<polygonLength;i++) {float value=dot(plane,vec3(polygon[i],1.0));range=vec2(min(range.x,value),max(range.y,value));}
  return range;
}
int clipped(vec2 p[12],int length,vec3 plane,out vec2 result[12]) {
  int count=0;
  for(int i=0;i<length;i++) {
    vec2 a=p[i],b=p[(i+1)%length];float da=dot(plane,vec3(a,1.0)),db=dot(plane,vec3(b,1.0));
    if(da>=0.0) {if(count>=12) {regionOverflow=true;return 0;}result[count++]=a;}
    if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {if(count>=12) {regionOverflow=true;return 0;}result[count++]=mix(a,b,da/(da-db));}
  }
  return count;
}
bool overlapDepth(vec2 q[3],int start,vec3 difference,out vec2 range) {
  vec2 overlap[12];int length=polygonLength;for(int i=0;i<length;i++) overlap[i]=polygon[i];
  for(int edge=start;edge<3 && length>2;edge++) {
    vec2 nextPoints[12];length=clipped(overlap,length,edgePlane(q[edge],q[(edge+1)%3]),nextPoints);
    for(int i=0;i<length;i++) overlap[i]=nextPoints[i];
  }
  if(length<3 || polygonArea(overlap,length)==0.0) return false;
  range=vec2(1e30,-1e30);
  for(int i=0;i<length;i++) {float depth=dot(difference,vec3(overlap[i],1.0));range.x=min(range.x,depth);range.y=max(range.y,depth);}
  return true;
}
void pushRegion(vec2 p[12],int length,uvec4 mask,ivec4 state) {
  if(length<3 || polygonArea(p,length)==0.0) return;
  if(regionCount>=16 || vertexCount+length>96) {regionOverflow=true;return;}
  for(int i=0;i<length;i++) regionVertices[vertexCount++]=p[i];
  regionLengths[regionCount]=length;regionMasks[regionCount]=mask;regionStates[regionCount]=state;regionCount++;
}
void splitRegion(vec3 plane,uvec4 positive,ivec4 positiveState,uvec4 negative,ivec4 negativeState) {
  for(int sideIndex=0;sideIndex<2;sideIndex++) {
    vec2 result[12];int length=clipped(polygon,polygonLength,sideIndex==0?plane:-plane,result);
    pushRegion(result,length,sideIndex==0?positive:negative,sideIndex==0?positiveState:negativeState);
  }
}
`

const resolve = `
  uvec4 initialMask=uvec4(0u);
  for(int i=0;i<total;i++) initialMask[i/32]|=1u<<uint(i%32);
  polygon[0]=vec2(0,0);polygon[1]=vec2(1,0);polygon[2]=vec2(1,1);polygon[3]=vec2(0,1);
  pushRegion(polygon,4,initialMask,ivec4(-1,0,-1,0));
  vec3 result=vec3(0.0);float conservedArea=0.0;int regionWork=0;
  while(regionCount>0 && !regionOverflow) {
    if(++regionWork>4096) { outputColor=vec4(1,0,1,-32);return; }
    regionCount--;
    polygonLength=regionLengths[regionCount];vertexCount-=polygonLength;
    vec2 center=vec2(0.0);for(int i=0;i<polygonLength;i++) {polygon[i]=regionVertices[vertexCount+i];center+=polygon[i];}center/=float(polygonLength);
    uvec4 candidateMask=regionMasks[regionCount];ivec4 state=regionStates[regionCount];
    if(state.x<0) {
      int chosen=-1;float nearest=1e30;bool contains=false;
      for(int i=0;i<total;i++) {
        if(!enabled(candidateMask,i)) continue;
        vec2 p[3];vec3 depth,color;face(pixelFaces[i],p,depth,color);
        bool rejected=false,inside=true;
        for(int edge=0;edge<3;edge++) {
          vec3 plane=edgePlane(p[edge],p[(edge+1)%3]);
          if(interval(plane).y<=0.0) rejected=true;
          if(dot(plane,vec3(center,1.0))<0.0) inside=false;
        }
        if(rejected) { candidateMask=exclude(candidateMask,i);continue; }
        float z=dot(depth,vec3(center,1.0));
        if(chosen<0 || (inside && !contains) || (inside==contains && (z<nearest || (z==nearest && pixelFaces[i]<pixelFaces[chosen])))) {
          chosen=i;nearest=z;contains=inside;
        }
      }
      if(chosen<0) { float area=polygonArea(polygon,polygonLength);result+=area*background;conservedArea+=area;continue; }
      state=ivec4(chosen,0,-1,0);
    }
    int chosen=state.x;vec2 p[3];vec3 depth,color;face(pixelFaces[chosen],p,depth,color);
    bool divided=false;
    for(int edge=state.y;edge<3;edge++) {
      vec3 plane=edgePlane(p[edge],p[(edge+1)%3]);
      if(interval(plane).x<0.0) {
        splitRegion(plane,candidateMask,ivec4(chosen,edge+1,-1,0),exclude(candidateMask,chosen),ivec4(-1,0,-1,0));
        divided=true;break;
      }
    }
    if(divided) continue;
    state.y=3;
    for(int turn=-1;turn<total;turn++) {
      int other=turn<0?state.z:turn;
      if(other<0 || other==chosen || (turn>=0 && other==state.z) || !enabled(candidateMask,other)) continue;
      vec2 q[3];vec3 coverDepth,coverColor;face(pixelFaces[other],q,coverDepth,coverColor);
      vec3 difference=depth-coverDepth;vec2 range=interval(difference);
      bool tied=range.x==0.0 && range.y==0.0;
      if(range.y<=0.0 && (!tied || pixelFaces[chosen]<pixelFaces[other])) { candidateMask=exclude(candidateMask,other);continue; }
      int start=state.z==other?state.w:0;
      vec2 overlapRange;
      if(!overlapDepth(q,start,difference,overlapRange) || (overlapRange.y<=0.0 && (overlapRange.x!=0.0 || overlapRange.y!=0.0 || pixelFaces[chosen]<pixelFaces[other]))) {
        candidateMask=exclude(candidateMask,other);continue;
      }
      for(int edge=start;edge<3;edge++) {
        vec3 plane=edgePlane(q[edge],q[(edge+1)%3]);
        if(interval(plane).x<0.0) {
          splitRegion(plane,candidateMask,ivec4(chosen,3,other,edge+1),exclude(candidateMask,other),ivec4(chosen,3,-1,0));
          divided=true;break;
        }
      }
      if(divided) break;
      if(range.x>=0.0) pushRegion(polygon,polygonLength,exclude(candidateMask,chosen),ivec4(other,3,-1,0));
      else splitRegion(difference,exclude(candidateMask,chosen),ivec4(other,3,-1,0),exclude(candidateMask,other),ivec4(chosen,3,-1,0));
      divided=true;break;
    }
    if(!divided) { float area=polygonArea(polygon,polygonLength);result+=area*color;conservedArea+=area; }
  }
  if(regionOverflow) outputColor=vec4(1,0,1,-31);
  else if(abs(conservedArea-1.0)>0.0001) outputColor=vec4(1,0,1,-33);
  else outputColor=vec4(result,1.0);
}
`

const prefix = hierarchyCoverageFragment.slice(
  0,
  hierarchyCoverageFragment.indexOf('  // Resolve likely foreground')
)
export const regionCoverageFragment =
  prefix.replace('void main() {', functions + '\nvoid main() {') + resolve
