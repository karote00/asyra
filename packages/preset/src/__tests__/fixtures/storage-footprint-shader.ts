import { storageOrientation } from './storage-orientation.js'

/** Source-owned projected union; no inter-source visibility or shading approximation. */
export function createStorageFootprintShader(maximumEdges: number) {
  return `
const MAX_EDGES:u32=${maximumEdges}u;
struct Face { corners:vec4f, other:vec4f, tone:vec4f, identity:vec4f }
struct Case { offset:u32, count:u32, padding:vec2u }
@group(0) @binding(0) var<storage,read> sources:array<Face>;
@group(0) @binding(1) var<storage,read> cases:array<Case>;
@group(0) @binding(2) var<storage,read_write> output:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> edges:array<vec4f>;
var<private> remaining:array<vec2f,64>;
var<private> count:u32;
var<private> maximum:u32;
var<private> failure:u32;
var<private> covered:f32;
${storageOrientation}
fn point(face:Face,index:u32)->vec2f {if(index==0u) {return face.corners.xy;}if(index==1u) {return face.corners.zw;}return face.other.xy;}
fn cross(a:vec2f,b:vec2f)->f32 {return a.x*b.y-a.y*b.x;}
fn clipped(a:vec2f,b:vec2f,face:Face,domain:vec2f,sourceId:f32,closing:bool,winding:f32)->vec2f {
  var span=domain;let direction=b-a;
  for(var e=0u;e<3u;e++) {
    let p=point(face,e);let d=point(face,(e+1u)%3u)-p;
    if(all(d==vec2f(0))) {continue;}
    let q=point(face,(e+1u)%3u);let da=orientation(p,q,a);let db=orientation(p,q,b);
    if(da==0.0 && db==0.0) {
      let alignment=dot(d,direction);
      if(closing) {if(alignment*winding<=0.0) {return vec2f(-1);}}
      else if(alignment>=0.0 && face.identity.x>sourceId) {return vec2f(-1);}
      continue;
    }
    if(da<0.0 && db<0.0) {return vec2f(-1);}
    if((da<0.0)!=(db<0.0)) {let t=da/(da-db);if(da<0.0) {span.x=max(span.x,t);} else {span.y=min(span.y,t);}}
    if(span.y<=span.x) {return vec2f(-1);}
  }
  return span;
}
fn pixelSpan(a:vec2f,b:vec2f)->vec2f {
  var span=vec2f(0,1);
  for(var axis=0u;axis<2u;axis++) {
    for(var side=0u;side<2u;side++) {
      let sign=select(1.0,-1.0,side==1u);let da=(a[axis]-f32(side))*sign;let db=(b[axis]-f32(side))*sign;
      if(da<0.0 && db<0.0) {return vec2f(-1);}
      if((da<0.0)!=(db<0.0)) {let t=da/(da-db);if(da<0.0) {span.x=max(span.x,t);} else {span.y=min(span.y,t);}}
    }
  }
  return span;
}
fn subtract(span:vec2f) {
  var i=0u;
  loop {
    if(i>=count) {break;}
    let interval=remaining[i];let low=max(interval.x,span.x);let high=min(interval.y,span.y);
    if(high<=low) {i++;continue;}
    covered+=high-low;
    if(low==interval.x && high==interval.y) {count--;remaining[i]=remaining[count];continue;}
    if(low==interval.x) {remaining[i].x=high;}
    else if(high==interval.y) {remaining[i].y=low;}
    else {if(count>=64u) {failure=31u;return;}remaining[count]=vec2f(high,interval.y);count++;remaining[i].y=low;maximum=max(maximum,count);}
    i++;
  }
}
@compute @workgroup_size(64)
fn footprintEdges(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];let index=id.x;if(index>=sample.count*3u+4u) {return;}
  var a:vec2f;var b:vec2f;var sourceId=-1.0;var winding=1.0;let closing=index>=sample.count*3u;
  if(closing) {
    let pixel=array<vec2f,4>(vec2f(0,0),vec2f(1,0),vec2f(1,1),vec2f(0,1));let e=index-sample.count*3u;a=pixel[e];b=pixel[(e+1u)%4u];
    // Increasing pixel coordinates retain tiny representable intervals near zero.
    if(e>=2u) {let swap=a;a=b;b=swap;winding=-1.0;}
  }
  else {
    let f=sources[sample.offset+index/3u];a=point(f,index%3u);b=point(f,(index+1u)%3u);sourceId=f.identity.x;
    if(all(a==b) || (a.x==b.x && (a.x==0.0 || a.x==1.0)) || (a.y==b.y && (a.y==0.0 || a.y==1.0))) {edges[id.y*MAX_EDGES+index]=vec4f(0);return;}
  }
  let domain=pixelSpan(a,b);
  if(domain.y<=domain.x) {edges[id.y*MAX_EDGES+index]=vec4f(0);return;}
  remaining[0]=domain;count=1u;maximum=1u;var tests=0u;
  for(var other=0u;other<sample.count;other++) {
    let f=sources[sample.offset+other];if(!closing && f.identity.x==sourceId) {continue;}
    tests++;let span=clipped(a,b,f,domain,sourceId,closing,winding);
    if(span.y>span.x) {subtract(span);}
    if(count==0u || failure!=0u) {break;}
  }
  var length=0.0;for(var i=0u;i<count;i++) {length+=remaining[i].y-remaining[i].x;}
  let weight=select(length,covered,closing);
  edges[id.y*MAX_EDGES+index]=vec4f(winding*cross(a,b)*weight*0.5,f32(maximum),f32(failure),f32(tests));
}
@compute @workgroup_size(64)
fn reduceFootprints(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&cases)) {return;}
  let sample=cases[id.x];var area=0.0;var maximum=0.0;var error=0.0;var work=0.0;
  for(var i=0u;i<sample.count*3u+4u;i++) {let e=edges[id.x*MAX_EDGES+i];area+=e.x;maximum=max(maximum,e.y);error=max(error,e.z);work+=e.w;}
  if((area < -0.0001 || area>1.0001) && error==0.0) {error=33.0;}
  let color=sources[sample.offset].tone.yzw;
  output[id.x*2u]=vec4f(vec3f(1)+area*(color-vec3f(1)),area);
  output[id.x*2u+1u]=vec4f(work,maximum,error,work);
}
`
}
