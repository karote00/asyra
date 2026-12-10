/** Test-only source-parallel visibility. Each invocation owns one source face. */
export const storageFaceShader = `
struct Face { edges:array<vec4f,3>, detail:vec4f }
struct Case { offset:u32, count:u32, padding:vec2u }
struct Polygon { points:array<vec2f,12>, count:u32 }
@group(0) @binding(0) var<storage,read> sources:array<Face>;
@group(0) @binding(1) var<storage,read> cases:array<Case>;
@group(0) @binding(2) var<storage,read_write> output:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> contributions:array<vec4f>;
var<private> vertices:array<vec2f,512>;
var<private> lengths:array<u32,64>;
var<private> starts:array<u32,64>;
var<private> regionCount:u32;
var<private> vertexCount:u32;
var<private> maximumStack:u32;
var<private> failure:u32;
fn depth(f:Face)->vec3f {return vec3f(f.edges[0].w,f.edges[1].w,f.edges[2].w);}
fn area(p:ptr<function,Polygon>)->f32 {
  var sum=0.0;
  for(var i=1u;i+1u<(*p).count;i++) {let a=(*p).points[i]-(*p).points[0];let b=(*p).points[i+1u]-(*p).points[0];sum+=a.x*b.y-a.y*b.x;}
  return abs(sum)*0.5;
}
fn interval(plane:vec3f,p:ptr<function,Polygon>)->vec2f {
  var result=vec2f(1e30,-1e30);
  for(var i=0u;i<(*p).count;i++) {let value=dot(plane,vec3f((*p).points[i],1));result=vec2f(min(result.x,value),max(result.y,value));}
  return result;
}
fn clip(p:ptr<function,Polygon>,plane:vec3f)->Polygon {
  var result:Polygon;
  for(var i=0u;i<(*p).count;i++) {
    let a=(*p).points[i];let b=(*p).points[(i+1u)%(*p).count];let da=dot(plane,vec3f(a,1));let db=dot(plane,vec3f(b,1));
    if(da>=0.0) {if(result.count>=12u) {failure=31u;return result;}result.points[result.count]=a;result.count++;}
    if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {if(result.count>=12u) {failure=31u;return result;}result.points[result.count]=mix(a,b,da/(da-db));result.count++;}
  }
  return result;
}
fn push(p:ptr<function,Polygon>,next:u32) {
  if((*p).count<3u || area(p)==0.0) {return;}
  if(regionCount>=64u || vertexCount+(*p).count>512u) {failure=31u;return;}
  for(var i=0u;i<(*p).count;i++) {vertices[vertexCount+i]=(*p).points[i];}
  vertexCount+=(*p).count;lengths[regionCount]=(*p).count;starts[regionCount]=next;regionCount++;
  maximumStack=max(maximumStack,regionCount);
}
@compute @workgroup_size(64)
fn resolveFaces(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];if(id.x>=sample.count) {return;}
  let source=sources[sample.offset+id.x];
  var p:Polygon;p.count=4u;p.points[0]=vec2f(0,0);p.points[1]=vec2f(1,0);p.points[2]=vec2f(1,1);p.points[3]=vec2f(0,1);
  for(var e=0u;e<3u;e++) {p=clip(&p,source.edges[e].xyz);}
  push(&p,0u);var work=0u;var visible=0.0;
  loop {
    if(regionCount==0u || failure!=0u) {break;}
    work++;if(work>4096u) {failure=32u;break;}
    regionCount--;p.count=lengths[regionCount];vertexCount-=p.count;let next=starts[regionCount];
    for(var v=0u;v<p.count;v++) {p.points[v]=vertices[vertexCount+v];}
    for(var i=next;i<sample.count;i++) {
      if(i==id.x) {continue;}
      let cover=sources[sample.offset+i];let difference=depth(source)-depth(cover);let coplanar=all(difference==vec3f(0));
      if(coplanar && cover.detail.w>source.detail.w) {continue;}
      var planes:array<vec3f,4>;planes[0]=cover.edges[0].xyz;planes[1]=cover.edges[1].xyz;planes[2]=cover.edges[2].xyz;planes[3]=difference;
      let total=select(4u,3u,coplanar);var separate=false;var inside=true;
      for(var e=0u;e<total;e++) {let range=interval(planes[e],&p);if(range.y<=0.0) {separate=true;break;}if(range.x<0.0) {inside=false;}}
      if(separate) {continue;}if(inside) {p.count=0u;break;}
      var overlap=p;for(var e=0u;e<total;e++) {overlap=clip(&overlap,planes[e]);}
      if(overlap.count<3u || area(&overlap)==0.0) {continue;}
      for(var e=0u;e<total;e++) {
        var outside=clip(&p,-planes[e]);push(&outside,i+1u);p=clip(&p,planes[e]);if(p.count<3u) {break;}
      }
      p.count=0u;break;
    }
    visible+=area(&p);
  }
  contributions[(sample.offset+id.x)*2u]=vec4f(visible*(source.detail.xyz-vec3f(1)),visible);
  contributions[(sample.offset+id.x)*2u+1u]=vec4f(f32(work),f32(maximumStack),f32(failure),0);
}
@compute @workgroup_size(64)
fn reduceFaces(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&cases)) {return;}
  let sample=cases[id.x];var sum=vec4f(0);var maximum=vec4f(0);
  for(var i=0u;i<sample.count;i++) {sum+=contributions[(sample.offset+i)*2u];maximum=max(maximum,contributions[(sample.offset+i)*2u+1u]);}
  output[id.x*2u]=vec4f(vec3f(1)+sum.xyz,sum.w);output[id.x*2u+1u]=maximum;
}
`
