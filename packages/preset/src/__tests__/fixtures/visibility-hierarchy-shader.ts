import { generalCoverageFragment } from './general-coverage-shader.js'

// Reuse the independent experiment's exact partition stage, changing only
// candidate discovery/projection. This is not imported by production rendering.
const helpers = generalCoverageFragment.slice(
  generalCoverageFragment.indexOf('float area('),
  generalCoverageFragment.indexOf('void main()')
)
const resolve = generalCoverageFragment.slice(
  generalCoverageFragment.indexOf('  if (total == 0)')
)

export const hierarchyCoverageFragment = `
precision highp float;
precision highp int;
uniform highp sampler2D triangles, nodes, projectedCorners, projectedPlane, projectedColor;
uniform mat4 viewProjection;
uniform vec2 viewport;
uniform vec3 background;
uniform int triangleWidth, nodeWidth;
out vec4 outputColor;
bool failed = false;
int clipWork = 0;
int failureCode = 0;
vec4 data(int i) { return texelFetch(triangles, ivec2(i % triangleWidth, i / triangleWidth), 0); }
vec4 nodeData(int i) { return texelFetch(nodes, ivec2(i % nodeWidth, i / nodeWidth), 0); }
bool face(int id, out vec2 p[3], out vec3 depth, out vec3 color) {
  ivec2 coordinate=ivec2(id % triangleWidth,id / triangleWidth);
  vec4 a=texelFetch(projectedCorners,coordinate,0);
  vec4 b=texelFetch(projectedPlane,coordinate,0);
  vec4 c=texelFetch(projectedColor,coordinate,0);
  vec2 origin=floor(gl_FragCoord.xy);
  p[0]=a.xy-origin; p[1]=a.zw-origin; p[2]=b.xy-origin;
  depth=vec3(b.zw,c.x+dot(b.zw,origin)); color=c.yzw;
  return any(notEqual(a.xy,a.zw));
}
bool outside(vec4 plane, vec3 low, vec3 high) {
  vec3 support=mix(low,high,greaterThanEqual(plane.xyz,vec3(0.0)));
  float value=dot(plane.xyz,support)+plane.w;
  float magnitude=dot(abs(plane.xyz),abs(support))+abs(plane.w);
  return value < -magnitude*0.000001;
}
${helpers
  .replace(
    'failed = true; count = 0; return;',
    'failed = true; failureCode = 1000 + clipWork; count = 0; return;'
  )
  .replaceAll(
    'failed = true; return;',
    'failed = true; failureCode = 2; return;'
  )}

void main() {
  mat4 rows=transpose(viewProjection);
  vec2 low=floor(gl_FragCoord.xy)/viewport*2.0-1.0;
  vec2 high=(floor(gl_FragCoord.xy)+1.0)/viewport*2.0-1.0;
  vec4 planes[6];
  planes[0]=rows[0]-low.x*rows[3]; planes[1]=high.x*rows[3]-rows[0];
  planes[2]=rows[1]-low.y*rows[3]; planes[3]=high.y*rows[3]-rows[1];
  planes[4]=rows[3]+rows[2]; planes[5]=rows[3]-rows[2];
  int work[32], count=1, visited=0, total=0;
  int pixelFaces[128]; work[0]=0;
  float fullDepth=1.0;
  while(count>0) {
    if(++visited>4096) { outputColor=vec4(1.0,0.0,1.0,-1.0); return; }
    int node=work[--count]; vec4 a=nodeData(node*2), b=nodeData(node*2+1);
    bool rejected=false;
    for(int i=0;i<6;i++) if(outside(planes[i],a.xyz,b.xyz)) rejected=true;
    if(outside(fullDepth*rows[3]-rows[2],a.xyz,b.xyz)) rejected=true;
    if(rejected) continue;
    if(a.w>=0.0) {
      if(count+2>32) { outputColor=vec4(1.0,0.0,1.0,-1.0); return; }
      int left=int(a.w), right=int(b.w);
      vec3 leftCenter=(nodeData(left*2).xyz+nodeData(left*2+1).xyz)*0.5;
      vec3 rightCenter=(nodeData(right*2).xyz+nodeData(right*2+1).xyz)*0.5;
      bool leftFirst=dot(rows[3],vec4(leftCenter,1.0))<dot(rows[3],vec4(rightCenter,1.0));
      work[count++]=leftFirst?right:left; work[count++]=leftFirst?left:right;
      continue;
    }
    int triangle=-int(a.w)-1;
    for(int fan=0;fan<3;fan++) {
      int id=triangle*3+fan; vec2 p[3]; vec3 depth,color;
      if(!face(id,p,depth,color)) continue;
      bool intersects=true, complete=true;
      if(max(p[0].x,max(p[1].x,p[2].x))<0.0 || min(p[0].x,min(p[1].x,p[2].x))>1.0 || max(p[0].y,max(p[1].y,p[2].y))<0.0 || min(p[0].y,min(p[1].y,p[2].y))>1.0) intersects=false;
      for(int edge=0;edge<3;edge++) {
        vec3 plane=edgePlane(p[edge],p[(edge+1)%3]);
        if(plane.z+max(0.0,plane.x)+max(0.0,plane.y)<0.0) intersects=false;
        if(plane.z+min(0.0,plane.x)+min(0.0,plane.y)<0.0) complete=false;
      }
      if(!intersects || depth.z+min(0.0,depth.x)+min(0.0,depth.y)>fullDepth) continue;
      if(complete) fullDepth=min(fullDepth,depth.z+max(0.0,depth.x)+max(0.0,depth.y));
      if(total>=128) { outputColor=vec4(1.0,0.0,1.0,-1.0); return; }
      pixelFaces[total++]=id;
    }
  }
${resolve
  .replace('failed = true; break;', 'failed = true; failureCode = 4; break;')
  .replace('failed = true; break;', 'failed = true; failureCode = 3; break;')
  .replaceAll(
    'vec4(1.0, 0.0, 1.0, -1.0)',
    'vec4(1.0, 0.0, 1.0, failed ? -float(total * 10000 + failureCode) : -5.0)'
  )}

`

/** Diagnostic only: preserve query work and expose its candidate count. */
export const hierarchyQueryFragment =
  hierarchyCoverageFragment.slice(
    0,
    hierarchyCoverageFragment.indexOf('  if (total == 0)')
  ) + 'outputColor=vec4(vec3(float(total)/128.0),1.0); }'
