import { storageOrientation } from './storage-orientation.js'

export function createStorageEnvelopeShader(
  maximumFaces: number,
  parts: 1 | 2 = 1
) {
  return `
const MAX_FACES:u32=${maximumFaces}u;
const BOUNDARY_PARTS:u32=${parts}u;
const BASE:u32=MAX_FACES*3u+4u;
const CAPACITY:u32=MAX_FACES*8u+4u;
struct Face { corners:vec4f, other:vec4f, tone:vec4f, identity:vec4f }
struct Case { offset:u32, count:u32, padding:vec2u }
struct Boundary { ends:vec4f, span:vec2f, pair:vec2i, key:u32, closing:i32, padding:vec2u }
struct Counter { count:atomic<u32>, failure:atomic<u32>, major:u32, writes:atomic<u32>, certificates:atomic<u32>, admitted:u32, admissionTests:u32, spans:atomic<u32> }
@group(0) @binding(0) var<storage,read> sources:array<Face>;
@group(0) @binding(1) var<storage,read> cases:array<Case>;
@group(0) @binding(2) var<storage,read_write> output:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> contributions:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> boundaries:array<Boundary>;
@group(0) @binding(5) var<storage,read_write> counters:array<Counter>;
@group(0) @binding(6) var<storage,read_write> ordered:array<u32>;
struct BoundarySchedule { dispatch:vec4u, groups:array<vec2u> }
@group(0) @binding(7) var<storage,read_write> schedule:BoundarySchedule;
@group(0) @binding(8) var<storage,read> scheduled:BoundarySchedule;
@group(0) @binding(9) var<storage,read> sourceMasks:array<u32>;
@group(0) @binding(10) var<storage,read_write> edgeProof:array<vec4u>;
struct PairSchedule { count:atomic<u32>, y:u32, z:u32, padding:u32, groups:array<vec2u> }
struct PairProof { count:u32, visits:atomic<u32>, groups:u32, padding:u32 }
@group(0) @binding(11) var<storage,read_write> pairSchedule:PairSchedule;
@group(0) @binding(12) var<storage,read> pairJobs:BoundarySchedule;
@group(0) @binding(13) var<storage,read_write> pairProof:array<PairProof>;
${storageOrientation}
@compute @workgroup_size(64)
fn prepareEnvelopeJobs(@builtin(global_invocation_id) invocation:vec3u) {
  let sample=invocation.x;if(sample>=arrayLength(&cases)) {return;}
  var offset=0u;
  for(var i=0u;i<sample;i++) {offset+=(min(atomicLoad(&counters[i].count),CAPACITY)*BOUNDARY_PARTS+3u)/4u;}
  let amount=(min(atomicLoad(&counters[sample].count),CAPACITY)*BOUNDARY_PARTS+3u)/4u;
  for(var i=0u;i<amount;i++) {schedule.groups[offset+i]=vec2u(sample,i*4u);}
  if(sample+1u==arrayLength(&cases)) {schedule.dispatch=vec4u(offset+amount,1,1,0);}
}
fn point(face:Face,index:u32)->vec2f {if(index==0u) {return face.corners.xy;}if(index==1u) {return face.corners.zw;}return face.other.xy;}
fn depth(face:Face)->vec3f {return vec3f(face.other.zw,face.tone.x);}
fn admittedSource(sample:u32,face:u32)->bool {return ordered[(arrayLength(&cases)*2u+sample)*MAX_FACES+face]!=0u;}
var<private> footprint:array<vec2f,8>;
var<private> temporary:array<vec2f,8>;
@compute @workgroup_size(64)
fn admitSources(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];if(id.x>=sample.count) {return;}
  let face=sources[sample.offset+id.x];var vertices=3u;var tests=0u;var retained=true;
  for(var i=0u;i<3u;i++) {footprint[i]=point(face,i);}
  for(var axis=0u;axis<2u;axis++) {for(var side=0u;side<2u;side++) {
    var count=0u;let sign=select(1.0,-1.0,side==1u);
    for(var i=0u;i<vertices;i++) {
      let a=footprint[i];let b=footprint[(i+1u)%vertices];let da=(a[axis]-f32(side))*sign;let db=(b[axis]-f32(side))*sign;
      if(da>=0.0) {temporary[count]=a;count++;}
      if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {var p=mix(a,b,da/(da-db));p[axis]=f32(side);temporary[count]=p;count++;}
    }
    vertices=count;for(var i=0u;i<count;i++) {footprint[i]=temporary[i];}
  }}
  if(vertices<3u) {retained=false;}
  for(var other=0u;other<sample.count && retained;other++) {
    if(other==id.x) {continue;}tests++;
    let candidate=sources[sample.offset+other];var covered=true;
    let tie=all(depth(candidate)==depth(face)) && candidate.identity.x<face.identity.x;
    for(var i=0u;i<vertices && covered;i++) {
      let p=footprint[i];
      if(!tie && depthBound(candidate,p,1.0)>=depthBound(face,p,-1.0)) {covered=false;break;}
      for(var e=0u;e<3u;e++) {if(orientationSign(point(candidate,e),point(candidate,(e+1u)%3u),p)<0.0) {covered=false;break;}}
    }
    if(covered) {retained=false;}
  }
  ordered[id.y*MAX_FACES+id.x]=tests;
  ordered[(arrayLength(&cases)*2u+id.y)*MAX_FACES+id.x]=select(0u,1u,retained);
}
@compute @workgroup_size(64)
fn countColors(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];if(id.x==0u) {
    atomicStore(&counters[id.y].count,0u);atomicStore(&counters[id.y].failure,0u);atomicStore(&counters[id.y].writes,0u);atomicStore(&counters[id.y].certificates,0u);atomicStore(&counters[id.y].spans,0u);
    var admitted=0u;var tests=0u;for(var i=0u;i<sample.count;i++) {admitted+=select(0u,1u,admittedSource(id.y,i));tests+=ordered[id.y*MAX_FACES+i];}
    counters[id.y].admitted=admitted;counters[id.y].admissionTests=tests;
  }
  if(id.x>=sample.count) {return;}
  let face=sources[sample.offset+id.x];let color=face.tone.yzw;var count=0u;var earlier=0u;var sameEarlier=0u;
  if(admittedSource(id.y,id.x)) {
    for(var i=0u;i<sample.count;i++) {
      if(!admittedSource(id.y,i)) {continue;}
      let other=sources[sample.offset+i];let value=other.tone.yzw;
      if(all(value==color)) {count++;sameEarlier+=select(0u,1u,other.identity.x<face.identity.x);}
      else if(value.x<color.x || (value.x==color.x && (value.y<color.y || (value.y==color.y && value.z<color.z)))) {earlier++;}
    }
    let rank=earlier+sameEarlier;
    ordered[(arrayLength(&cases)*3u+id.y)*MAX_FACES+rank]=earlier;
    ordered[(arrayLength(&cases)*4u+id.y)*MAX_FACES+rank]=id.x;
  }
  ordered[(arrayLength(&cases)+id.y)*MAX_FACES+id.x]=count;
}
@compute @workgroup_size(64)
fn prepareIntersectionJobs(@builtin(global_invocation_id) invocation:vec3u) {
  let sample=invocation.x;if(sample>=arrayLength(&cases)) {return;}
  var pairs=0u;
  for(var rank=0u;rank<counters[sample].admitted;rank++) {
    ordered[(arrayLength(&cases)*5u+sample)*MAX_FACES+rank]=pairs;
    pairs+=ordered[(arrayLength(&cases)*3u+sample)*MAX_FACES+rank];
  }
  let groups=(pairs+63u)/64u;
  pairProof[sample].count=pairs;atomicStore(&pairProof[sample].visits,0u);pairProof[sample].groups=groups;
  let offset=atomicAdd(&pairSchedule.count,groups);
  if(offset+groups>arrayLength(&pairSchedule.groups)) {atomicStore(&counters[sample].failure,42u);return;}
  for(var i=0u;i<groups;i++) {pairSchedule.groups[offset+i]=vec2u(sample,i*64u);}
}
@compute @workgroup_size(64)
fn orderSources(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];if(id.x>=sample.count || !admittedSource(id.y,id.x)) {return;}
  let face=sources[sample.offset+id.x];let color=sources[sample.offset+counters[id.y].major].tone.yzw;
  let terminal=all(face.tone.yzw==color);var rank=0u;
  for(var i=0u;i<sample.count;i++) {
    if(!admittedSource(id.y,i)) {continue;}
    let other=sources[sample.offset+i];let otherTerminal=all(other.tone.yzw==color);
    if((!otherTerminal && terminal) || (otherTerminal==terminal && other.identity.x<face.identity.x)) {rank++;}
  }
  ordered[id.y*MAX_FACES+rank]=id.x;
}
fn cross(a:vec2f,b:vec2f)->f32 {return orientation(vec2f(0),a,b);}
fn pixelSpan(a:vec2f,b:vec2f,domain:vec2f)->vec2f {
  var span=domain;
  for(var axis=0u;axis<2u;axis++) {for(var side=0u;side<2u;side++) {
    let sign=select(1.0,-1.0,side==1u);let da=(a[axis]-f32(side))*sign;let db=(b[axis]-f32(side))*sign;
    if(da<0.0 && db<0.0) {return vec2f(-1);}
    if((da<0.0)!=(db<0.0)) {let t=da/(da-db);if(da<0.0) {span.x=max(span.x,t);} else {span.y=min(span.y,t);}}
  }}return span;
}
fn faceSpanPair(boundary:Boundary,face:Face)->vec2u {
  var span=boundary.span;let a=boundary.ends.xy;let b=boundary.ends.zw;let direction=b-a;
  var disabled=vec2u(0u);let empty=bitcast<vec2u>(vec2f(1,0));
  for(var e=0u;e<3u;e++) {
    let p=point(face,e);let q=point(face,(e+1u)%3u);let sa=orientationSign(p,q,a);let sb=orientationSign(p,q,b);
    if(sa==0.0 && sb==0.0) {let alignment=dot(q-p,direction);disabled|=select(vec2u(0u),vec2u(2147483648u),vec2<bool>((alignment<0.0),(alignment>0.0)));}
    if(sa<0.0 && sb<0.0) {return empty;}
    if((sa<0.0)!=(sb<0.0)) {
      var t=select(0.0,1.0,sb==0.0);
      if(sa!=0.0 && sb!=0.0) {let da=orientation(p,q,a);let db=orientation(p,q,b);t=da/(da-db);}
      if(sa<0.0) {span.x=max(span.x,t);} else {span.y=min(span.y,t);}
    }
    if(span.y<=span.x) {return empty;}
  }
  return bitcast<vec2u>(span)|disabled;
}
fn spanSide(pair:vec2u,side:f32)->vec2f {
  if((side>0.0 && (pair.x&2147483648u)!=0u)||(side<0.0 && (pair.y&2147483648u)!=0u)) {return vec2f(-1);}
  return bitcast<vec2f>(pair&vec2u(2147483647u));
}
fn faceSpan(boundary:Boundary,face:Face,side:f32)->vec2f {return spanSide(faceSpanPair(boundary,face),side);}
fn depthBound(face:Face,point:vec2f,sign:f32)->f32 {
  let plane=depth(face);let p=vec3f(point,1);
  return dot(plane,p)+sign*0.0000019073486328125*dot(abs(plane),abs(p));
}
fn endpointDepths(face:Face,boundary:Boundary,sign:f32)->vec2f {
  let a=mix(boundary.ends.xy,boundary.ends.zw,boundary.span.x);
  let b=mix(boundary.ends.xy,boundary.ends.zw,boundary.span.y);
  return vec2f(depthBound(face,a,sign),depthBound(face,b,sign));
}
fn hidden(sampleIndex:u32,boundary:Boundary,minimum:vec2f)->bool {
  let sample=cases[sampleIndex];var inspected=0u;
  for(var i=0u;i<sample.count;i++) {
    if(!admittedSource(sampleIndex,i)) {continue;}
    let face=sources[sample.offset+i];inspected++;
    if(any(endpointDepths(face,boundary,1.0)>=minimum)) {continue;}
    let pair=faceSpanPair(boundary,face);let left=spanSide(pair,1.0);let right=spanSide(pair,-1.0);
    if(all(left==boundary.span) && all(right==boundary.span)) {atomicAdd(&counters[sampleIndex].certificates,inspected);return true;}
  }
  atomicAdd(&counters[sampleIndex].certificates,inspected);return false;
}
fn emitBoundary(sample:u32,boundary:Boundary) {
  if(boundary.span.y<=boundary.span.x) {return;}
  let slot=atomicAdd(&counters[sample].count,1u);
  if(slot>=CAPACITY) {atomicStore(&counters[sample].failure,41u);return;}
  boundaries[sample*CAPACITY+slot]=boundary;
}
@compute @workgroup_size(64)
fn buildBoundaries(@builtin(global_invocation_id) id:vec3u) {
  let sample=cases[id.y];let index=id.x;
  if(index==0u) {
    var best=0u;let offset=(arrayLength(&cases)+id.y)*MAX_FACES;
    for(var i=1u;i<sample.count;i++) {
      if(ordered[offset+i]>ordered[offset+best] || (ordered[offset+i]==ordered[offset+best] && sources[sample.offset+i].identity.x<sources[sample.offset+best].identity.x)) {best=i;}
    }
    counters[id.y].major=best;
  }
  let pixel=array<vec2f,4>(vec2f(0,0),vec2f(1,0),vec2f(1,1),vec2f(0,1));
  if(index<BASE) {
    var boundary:Boundary;boundary.key=index;boundary.pair=vec2i(-1);
    if(index<4u) {
      var a=pixel[index];var b=pixel[(index+1u)%4u];boundary.closing=1;
      if(index>=2u) {let swap=a;a=b;b=swap;boundary.closing=-1;}
      boundary.ends=vec4f(a,b);boundary.span=vec2f(0,1);
    } else if(index<sample.count*3u+4u) {
      let edge=index-4u;let face=sources[sample.offset+edge/3u];let a=point(face,edge%3u);let b=point(face,(edge+1u)%3u);
      let sourceBoundary=(sourceMasks[sample.offset+edge/3u]>>(edge%3u))&1u;var comparisons=0u;
      boundary.ends=vec4f(a,b);boundary.span=pixelSpan(a,b,vec2f(0,1));
      if(!admittedSource(id.y,edge/3u)) {boundary.span=vec2f(0);}
      // A certified internal edge is absent from the canonical boundary set.
      if(sample.padding.y!=0u && sourceBoundary==0u) {boundary.span=vec2f(0);}
      if(all(a==b)||(a.x==b.x && (a.x==0.0 || a.x==1.0))||(a.y==b.y && (a.y==0.0 || a.y==1.0))) {boundary.span=vec2f(0);}
      var unique=true;var matches=0u;var continuous=false;var minimum=vec2f(1e30);
      for(var other=0u;other<sample.count && unique && boundary.span.y>boundary.span.x;other++) {
        if(!admittedSource(id.y,other)) {continue;}
        let candidate=sources[sample.offset+other];
        for(var e=0u;e<3u;e++) {
          if(sample.padding.y!=0u && ((sourceMasks[sample.offset+other]>>e)&1u)==0u) {continue;}
          comparisons++;
          let p=point(candidate,e);let q=point(candidate,(e+1u)%3u);
          let reverse=all(a==q) && all(b==p);
          if((all(a==p) && all(b==q)) || reverse) {
            if(other*3u+e<edge) {unique=false;break;}
            matches++;
            minimum=min(minimum,endpointDepths(candidate,boundary,-1.0));
            var connected=all(depth(face)==depth(candidate));
            if(sample.padding.x!=0u) {connected=face.identity[1u+edge%3u]==candidate.identity[1u+(e+1u)%3u] && face.identity[1u+(edge+1u)%3u]==candidate.identity[1u+e];}
            if(other*3u+e!=edge) {continuous=reverse && connected && all(face.tone.yzw==candidate.tone.yzw);}
          }
        }
      }
      if(unique && matches==2u && continuous) {
        for(var other=0u;other<sample.count;other++) {
          if(!admittedSource(id.y,other)) {continue;}
          let candidate=sources[sample.offset+other];if(all(face.tone.yzw==candidate.tone.yzw)) {continue;}
          let difference=depth(candidate)-depth(face);
          if(dot(difference,vec3f(a,1))==0.0 && dot(difference,vec3f(b,1))==0.0) {continuous=false;break;}
        }
      } else {continuous=false;}
      if(!unique || continuous) {boundary.span=vec2f(0);}
      else if(boundary.span.y>boundary.span.x && hidden(id.y,boundary,minimum)) {boundary.span=vec2f(0);}
      edgeProof[sample.offset*3u+edge]=vec4u(sourceBoundary,comparisons,0,0);
    }
    emitBoundary(id.y,boundary);
  }
}
@compute @workgroup_size(64)
fn buildIntersections(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32) {
  let job=pairJobs.groups[group.x];let id=vec2u(job.y+lane,job.x);let sample=cases[id.y];
  if(id.x>=pairProof[id.y].count) {return;}
  atomicAdd(&pairProof[id.y].visits,1u);
  let prefix=(arrayLength(&cases)*5u+id.y)*MAX_FACES;
  var low=0u;var high=counters[id.y].admitted;
  while(low<high) {let middle=(low+high)/2u;if(ordered[prefix+middle]<=id.x) {low=middle+1u;} else {high=middle;}}
  let rank=low-1u;let sorted=(arrayLength(&cases)*4u+id.y)*MAX_FACES;
  let source=ordered[sorted+rank];let partner=ordered[sorted+id.x-ordered[prefix+rank]];
  let i=max(source,partner);let j=min(source,partner);let index=i*MAX_FACES+j;
  let a=sources[sample.offset+i];let b=sources[sample.offset+j];
  if(all(a.tone.yzw==b.tone.yzw)) {atomicStore(&counters[id.y].failure,43u);return;}
  let difference=depth(a)-depth(b);
  if(all(difference.xy==vec2f(0)) || difference.z+min(0.0,difference.x)+min(0.0,difference.y)>0.0 || difference.z+max(0.0,difference.x)+max(0.0,difference.y)<0.0) {return;}
  var boundary:Boundary;boundary.pair=vec2i(i32(i),i32(j));boundary.key=BASE+index;
  if(abs(difference.x)<abs(difference.y)) {boundary.ends=vec4f(0,-difference.z/difference.y,1,-(difference.x+difference.z)/difference.y);}
  else {boundary.ends=vec4f(-difference.z/difference.x,0,-(difference.y+difference.z)/difference.x,1);}
  boundary.span=pixelSpan(boundary.ends.xy,boundary.ends.zw,vec2f(0,1));
  boundary.span=faceSpan(boundary,a,0.0);boundary.span=faceSpan(boundary,b,0.0);
  if(boundary.span.y<=boundary.span.x) {return;}
  if(hidden(id.y,boundary,min(endpointDepths(a,boundary,-1.0),endpointDepths(b,boundary,-1.0)))) {return;}
  emitBoundary(id.y,boundary);
}
var<workgroup> sourceSpans:array<vec2u,MAX_FACES*4u>;
var<private> current:array<vec4f,64>;
var<private> domains:array<vec2f,64>;
var<private> count:u32;
var<private> maximum:u32;
var<private> error:u32;
var<private> tests:u32;
var<private> writes:u32;
var<private> ownershipTests:u32;
var<private> visited:vec2u;
fn mark(index:u32,known:bool) {
  let word=index/32u;let bit=1u<<(index%32u);
  visited[word]=(visited[word]&~bit)|select(0u,bit,known);
}
fn known(index:u32)->bool {return (visited[index/32u]&(1u<<(index%32u)))!=0u;}
fn validBits(amount:u32)->u32 {if(amount>=32u) {return 0xffffffffu;}return (1u<<amount)-1u;}
fn unvisited()->u32 {
  let low=validBits(min(count,32u))&~visited.x;
  if(low!=0u) {return firstTrailingBit(low);}
  if(count>32u) {let high=validBits(count-32u)&~visited.y;if(high!=0u) {return 32u+firstTrailingBit(high);}}
  return 64u;
}
fn remove(index:u32) {
  count--;
  let moved=known(count);
  if(index<count) {current[index]=current[count];writes++;mark(index,moved);}
  mark(count,false);
}
fn add(low:f32,high:f32,owner:f32) {
  if(high<=low) {return;}
  if(count>=64u) {error=31u;return;}
  current[count]=vec4f(low,high,owner,0);writes++;mark(count,true);count++;maximum=max(maximum,count);
}
fn insert(low:f32,high:f32,owner:f32) {
  if(high<=low) {return;}
  var a=low;var b=high;var i=0u;
  loop {
    if(i>=count) {break;}
    let part=current[i];
    if(part.z==owner && (part.y==a || part.x==b)) {a=min(a,part.x);b=max(b,part.y);remove(i);i=0u;}
    else {i++;}
  }
  add(a,b,owner);
}
fn choose(start:f32,slope:f32,t:f32,derivative:f32,newId:f32,oldId:f32,i:f32,old:f32)->f32 {
  let z=start+slope*t;return select(old,i,z<0.0 || (z==0.0 && (derivative<0.0 || (derivative==0.0 && newId<oldId))));
}
@compute @workgroup_size(64)
fn resolveEnvelopes(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) local:u32) {
  let segment=local/16u;let lane=local%16u;let entry=scheduled.groups[group.x];let id=vec3u(entry.y+segment,entry.x,0u);
  let available=min(atomicLoad(&counters[id.y].count),CAPACITY)*BOUNDARY_PARTS;let sourceCount=counters[id.y].admitted;
  if(id.x<available) {
    let boundary=boundaries[id.y*CAPACITY+id.x/BOUNDARY_PARTS];let sample=cases[id.y];
    for(var rank=lane;rank<sourceCount;rank+=16u) {
      let source=ordered[id.y*MAX_FACES+rank];sourceSpans[segment*MAX_FACES+rank]=faceSpanPair(boundary,sources[sample.offset+source]);
    }
    if(lane==0u) {atomicAdd(&counters[id.y].spans,sourceCount);}
  }
  workgroupBarrier();
  if(lane!=0u) {return;}
  let index=id.x/BOUNDARY_PARTS;let division=id.x%BOUNDARY_PARTS;let job=id.y*CAPACITY*BOUNDARY_PARTS+id.x;
  if(index>=CAPACITY) {return;}
  contributions[job*2u]=vec4f(0);contributions[job*2u+1u]=vec4f(0);
  let total=min(atomicLoad(&counters[id.y].count),CAPACITY);
  if(index>=total) {return;}
  let boundary=boundaries[id.y*CAPACITY+index];
  if(boundary.span.y<=boundary.span.x) {return;}
  let sample=cases[id.y];let dominant=sources[sample.offset+counters[id.y].major].tone.yzw;
  let a=boundary.ends.xy;let b=boundary.ends.zw;let direction=b-a;let normal=vec2f(-direction.y,direction.x);
  let axis=select(1u,0u,abs(direction.x)>=abs(direction.y));if(direction[axis]==0.0) {return;}
  let domain=mix(vec2f(boundary.span.x),vec2f(boundary.span.y),vec2f(f32(division),f32(division+1u))/f32(BOUNDARY_PARTS));
  var integral=vec3f(0);
  add(domain.x,domain.y,-1.0);
  for(var previous=0u;previous<total;previous++) {
    let p=boundaries[id.y*CAPACITY+previous];if(p.key>=boundary.key || p.span.y<=p.span.x) {continue;}
    ownershipTests++;
    if(orientationSign(a,b,p.ends.xy)!=0.0 || orientationSign(a,b,p.ends.zw)!=0.0) {continue;}
    let t0=(mix(p.ends[axis],p.ends[axis+2u],p.span.x)-a[axis])/direction[axis];
    let t1=(mix(p.ends[axis],p.ends[axis+2u],p.span.y)-a[axis])/direction[axis];
    let low=min(t0,t1);let high=max(t0,t1);visited=vec2u(0);
    loop {
      let k=unvisited();if(k>=count || error!=0u) {break;}mark(k,true);
      let part=current[k];let l=max(part.x,low);let h=min(part.y,high);
      if(h<=l) {continue;}
      remove(k);add(part.x,l,-1.0);add(h,part.y,-1.0);
    }
    if(count==0u || error!=0u) {break;}
  }
  let domainCount=count;
  for(var k=0u;k<count;k++) {domains[k]=current[k].xy;writes++;}
  for(var sideIndex=0u;sideIndex<2u;sideIndex++) {
    let side=select(1.0,-1.0,sideIndex==1u);count=domainCount;
    for(var k=0u;k<count;k++) {current[k]=vec4f(domains[k],-1,0);writes++;}
    if(!(boundary.closing!=0 && f32(boundary.closing)!=side)) {
      for(var rank=0u;rank<counters[id.y].admitted && count>0u && error==0u;rank++) {
        let i=ordered[id.y*MAX_FACES+rank];
        let face=sources[sample.offset+i];let span=spanSide(sourceSpans[segment*MAX_FACES+rank],side);if(span.y<=span.x) {continue;}
        let terminal=all(face.tone.yzw==dominant);visited=vec2u(0);
        loop {
          let k=unvisited();if(k>=count || error!=0u) {break;}mark(k,true);tests++;
          let part=current[k];var low=max(part.x,span.x);var high=min(part.y,span.y);
          if(high<=low || part.z==-2.0) {continue;}
          if(part.z>=0.0) {
            let old=sources[sample.offset+u32(part.z)];let difference=depth(face)-depth(old);
            let owned=(boundary.pair.x==i32(i) && boundary.pair.y==i32(part.z)) || (boundary.pair.y==i32(i) && boundary.pair.x==i32(part.z));
            let start=select(dot(difference,vec3f(a,1)),0.0,owned);let slope=select(dot(difference.xy,direction),0.0,owned);let derivative=side*dot(difference.xy,normal);
            let crossing=-start/slope;
            if(crossing>low && crossing<high) {
              if(slope>0.0) {high=crossing;}else {low=crossing;}
            } else if(choose(start,slope,(low+high)*0.5,derivative,face.identity.x,old.identity.x,f32(i),part.z)!=f32(i)) {continue;}
          }
          if(high<=low) {continue;}
          remove(k);insert(low,high,select(f32(i),-2.0,terminal));add(part.x,low,part.z);add(high,part.y,part.z);
        }
      }
    }
    for(var k=0u;k<count;k++) {let part=current[k];var shade=vec3f(1);if(part.z>=0.0) {shade=sources[sample.offset+u32(part.z)].tone.yzw;}else if(part.z==-2.0) {shade=dominant;}integral+=side*(part.y-part.x)*shade;}
  }
  contributions[job*2u]=vec4f(integral*cross(a,b)*0.5,0);
  contributions[job*2u+1u]=vec4f(f32(tests),f32(maximum),f32(error),f32(ownershipTests));
  atomicAdd(&counters[id.y].writes,writes);
}
@compute @workgroup_size(64)
fn reduceEnvelopes(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&cases)) {return;}
  var color=vec3f(1);var work=0.0;var ownership=0.0;var maximum=0.0;var error=f32(atomicLoad(&counters[id.x].failure));
  let total=min(CAPACITY,atomicLoad(&counters[id.x].count));
  for(var i=0u;i<total*BOUNDARY_PARTS;i++) {let address=(id.x*CAPACITY*BOUNDARY_PARTS+i)*2u;let result=contributions[address];let metrics=contributions[address+1u];color+=result.xyz;work+=metrics.x;ownership+=metrics.w;maximum=max(maximum,metrics.y);error=max(error,metrics.z);}
  output[id.x*2u]=vec4f(color,f32(total));output[id.x*2u+1u]=vec4f(work,maximum,error,ownership);
}
`
}
