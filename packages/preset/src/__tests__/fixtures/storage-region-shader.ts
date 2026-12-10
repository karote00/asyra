/** Test-only exact constant-color visibility resolver; no runtime imports. */
export function createStorageRegionShader(
  lanes: 1 | 32 | 64 = 64,
  divisions = 1
) {
  if (![1, 2, 4, 8, 16, 32].includes(divisions)) {
    throw new Error('Invalid integration subdivision')
  }

  return `
const LANE_COUNT:u32=${lanes}u;
const DIVISIONS:u32=${divisions}u;
const CELLS:u32=${divisions * divisions}u;
struct Face { edges:array<vec4f,3>, detail:vec4f }
struct Case { offset:u32, count:u32, padding:vec2u }
struct Polygon { points:array<vec2f,12>, count:u32 }
struct Mask { words:array<u32,32> }
@group(0) @binding(0) var<storage,read> sources:array<Face>;
@group(0) @binding(1) var<storage,read> cases:array<Case>;
@group(0) @binding(2) var<storage,read_write> output:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> reduced:array<vec4f>;
var<workgroup> sourceOffset:u32;
var<workgroup> total:u32;
var<workgroup> candidateWords:array<atomic<u32>,32>;
var<workgroup> candidateIds:array<u32,1024>;
var<workgroup> candidateCount:u32;
var<workgroup> initialCover:i32;
var<workgroup> vertices:array<vec2f,512>;
var<workgroup> lengths:array<u32,64>;
var<workgroup> masks:array<Mask,64>;
var<workgroup> states:array<vec4i,64>;
var<workgroup> regionCount:u32;
var<workgroup> vertexCount:u32;
var<workgroup> maximumStack:u32;
var<workgroup> polygon:Polygon;
var<workgroup> state:vec4i;
var<workgroup> center:vec2f;
var<workgroup> choices:array<vec4f,${lanes}>;
var<workgroup> colorLow:array<vec4f,${lanes}>;
var<workgroup> colorHigh:array<vec4f,${lanes}>;
var<workgroup> failure:atomic<u32>;
var<workgroup> action:u32;
var<workgroup> work:u32;
var<workgroup> result:vec3f;
var<workgroup> conserved:f32;
fn face(id:u32)->Face {return sources[sourceOffset+id];}
fn depth(f:Face)->vec3f {return vec3f(f.edges[0].w,f.edges[1].w,f.edges[2].w);}
fn area(p:Polygon)->f32 {
  var sum=0.0;
  for(var i=1u;i+1u<p.count;i++) {let a=p.points[i]-p.points[0];let b=p.points[i+1u]-p.points[0];sum+=a.x*b.y-a.y*b.x;}
  return abs(sum)*0.5;
}
fn regionRange(plane:vec3f)->vec2f {
  var result=vec2f(1e30,-1e30);
  for(var i=0u;i<polygon.count;i++) {let value=dot(plane,vec3f(polygon.points[i],1));result=vec2f(min(result.x,value),max(result.y,value));}
  return result;
}
fn localRange(plane:vec3f,p:ptr<function,Polygon>)->vec2f {
  var result=vec2f(1e30,-1e30);
  for(var i=0u;i<(*p).count;i++) {let value=dot(plane,vec3f((*p).points[i],1));result=vec2f(min(result.x,value),max(result.y,value));}
  return result;
}
fn clipped(p:Polygon,plane:vec3f)->Polygon {
  var result:Polygon;
  for(var i=0u;i<p.count;i++) {
    let a=p.points[i];let b=p.points[(i+1u)%p.count];let da=dot(plane,vec3f(a,1));let db=dot(plane,vec3f(b,1));
    if(da>=0.0) {if(result.count>=12u) {atomicStore(&failure,31u);return result;}result.points[result.count]=a;result.count++;}
    if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {if(result.count>=12u) {atomicStore(&failure,31u);return result;}result.points[result.count]=mix(a,b,da/(da-db));result.count++;}
  }
  return result;
}
fn enabled(id:u32)->bool {return (atomicLoad(&candidateWords[id/32u]) & (1u<<(id%32u)))!=0u;}
fn remove(id:u32) {atomicAnd(&candidateWords[id/32u],~(1u<<(id%32u)));}
fn currentMask()->Mask {var m:Mask;for(var i=0u;i<32u;i++) {m.words[i]=atomicLoad(&candidateWords[i]);}return m;}
fn without(m:Mask,id:u32)->Mask {var result=m;result.words[id/32u]&=~(1u<<(id%32u));return result;}
fn push(p:Polygon,m:Mask,s:vec4i) {
  if(p.count<3u || area(p)==0.0) {return;}
  if(regionCount>=64u || vertexCount+p.count>512u) {atomicStore(&failure,31u);return;}
  for(var i=0u;i<p.count;i++) {vertices[vertexCount+i]=p.points[i];}
  vertexCount+=p.count;lengths[regionCount]=p.count;masks[regionCount]=m;states[regionCount]=s;regionCount++;
  maximumStack=max(maximumStack,regionCount);
}
fn split(plane:vec3f,positive:Mask,positiveState:vec4i,negative:Mask,negativeState:vec4i) {
  push(clipped(polygon,plane),positive,positiveState);
  push(clipped(polygon,-plane),negative,negativeState);
  action=2u;
}
fn finish(color:vec3f) {let weight=area(polygon);result+=weight*color;conserved+=weight;action=2u;}
fn nearer(a:vec4f,b:vec4f)->bool {
  return a.x>=0.0 && (b.x<0.0 || a.y>b.y || (a.y==b.y && (a.z<b.z || (a.z==b.z && a.w<b.w))));
}
fn preferred(a:vec4f,b:vec4f)->bool {
  return a.x>=0.0 && (b.x<0.0 || a.z>b.z || (a.z==b.z && (a.y>b.y || (a.y==b.y && a.w<b.w))));
}
@compute @workgroup_size(${lanes})
fn resolve(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3u) {
  if(lane==0u) {
    sourceOffset=cases[group.x/CELLS].offset;total=cases[group.x/CELLS].count;
    if(total>1024u) {atomicStore(&failure,41u);} else {
      var mask:Mask;
      for(var word=0u;word<32u;word++) {
        let remaining=total-min(total,word*32u);
        if(remaining>=32u) {mask.words[word]=0xffffffffu;} else if(remaining>0u) {mask.words[word]=(1u<<remaining)-1u;}
      }
      let cell=group.x%CELLS;let origin=vec2f(f32(cell%DIVISIONS),f32(cell/DIVISIONS))/f32(DIVISIONS);let size=1.0/f32(DIVISIONS);
      var p:Polygon;p.count=4u;p.points[0]=origin;p.points[1]=origin+vec2f(size,0);p.points[2]=origin+vec2f(size,size);p.points[3]=origin+vec2f(0,size);
      polygon=p;
      for(var word=0u;word<32u;word++) {atomicStore(&candidateWords[word],mask.words[word]);}
      push(p,mask,vec4i(-1,0,-1,0));
    }
  }
  workgroupBarrier();
  // A source covering this complete integration cell certifies hidden sources
  // before any topology split. Choice order never decides partial visibility.
  var coverChoice=vec4f(-1,0,0,0);
  for(var id=lane;id<total;id+=LANE_COUNT) {
    let f=face(id);var covers=true;
    for(var e=0u;e<3u;e++) {if(regionRange(f.edges[e].xyz).x<0.0) {covers=false;}}
    let candidate=vec4f(f32(id),1,regionRange(depth(f)).y,f.detail.w);
    if(covers && nearer(candidate,coverChoice)) {coverChoice=candidate;}
  }
  choices[lane]=coverChoice;workgroupBarrier();
  if(lane==0u) {
    var selected=vec4f(-1,0,0,0);
    for(var i=0u;i<LANE_COUNT;i++) {if(nearer(choices[i],selected)) {selected=choices[i];}}
    initialCover=i32(selected.x);
  }
  workgroupBarrier();
  if(initialCover>=0) {
    let cover=face(u32(initialCover));
    for(var id=lane;id<total;id+=LANE_COUNT) {
      if(id==u32(initialCover)) {continue;}
      let f=face(id);var overlap=polygon;
      for(var e=0u;e<3u;e++) {overlap=clipped(overlap,f.edges[e].xyz);}
      if(overlap.count<3u || area(overlap)==0.0) {remove(id);continue;}
      let range=localRange(depth(f)-depth(cover),&overlap);
      if(range.x>=0.0 && (range.y>0.0 || f.detail.w>cover.detail.w)) {remove(id);}
    }
  }
  workgroupBarrier();
  if(lane==0u && regionCount>0u) {masks[regionCount-1u]=currentMask();}
  workgroupBarrier();
  for(var step=0u;step<4096u;step++) {
    if(lane==0u) {
      action=0u;
      if(regionCount==0u || atomicLoad(&failure)!=0u) {action=1u;} else {
        work++;regionCount--;polygon.count=lengths[regionCount];vertexCount-=polygon.count;state=states[regionCount];center=vec2f(0);
        for(var i=0u;i<polygon.count;i++) {polygon.points[i]=vertices[vertexCount+i];center+=polygon.points[i];}center/=f32(polygon.count);
        candidateCount=0u;
        for(var i=0u;i<32u;i++) {
          var word=masks[regionCount].words[i];atomicStore(&candidateWords[i],word);
          loop {if(word==0u) {break;}let bit=firstTrailingBit(word);candidateIds[candidateCount]=i*32u+bit;candidateCount++;word&=word-1u;}
        }
      }
    }
    if(workgroupUniformLoad(&action)==1u) {break;}
    var best=vec4f(-1,0,0,0);
    if(state.x<0) {
      for(var position=lane;position<candidateCount;position+=LANE_COUNT) {
        let i=candidateIds[position];
        if(!enabled(i)) {continue;}
        let f=face(i);var rejected=false;var inside=true;
        for(var e=0u;e<3u;e++) {let plane=f.edges[e].xyz;if(regionRange(plane).y<=0.0) {rejected=true;}if(dot(plane,vec3f(center,1))<0.0) {inside=false;}}
        if(rejected) {remove(i);continue;}
        let candidate=vec4f(f32(i),select(0.0,1.0,inside),dot(depth(f),vec3f(center,1)),f.detail.w);
        if(nearer(candidate,best)) {best=candidate;}
      }
    }
    choices[lane]=best;workgroupBarrier();
    if(lane==0u) {
      if(state.x<0) {
        var selected=vec4f(-1,0,0,0);
        for(var i=0u;i<LANE_COUNT;i++) {if(nearer(choices[i],selected)) {selected=choices[i];}}
        if(selected.x<0.0) {finish(vec3f(1));} else {state=vec4i(i32(selected.x),0,-1,0);}
      }
      if(action==0u) {
        let chosen=u32(state.x);let f=face(chosen);let mask=currentMask();
        for(var e=u32(state.y);e<3u;e++) {
          let plane=f.edges[e].xyz;
          if(regionRange(plane).x<0.0) {split(plane,mask,vec4i(state.x,i32(e+1u),-1,0),without(mask,chosen),vec4i(-1,0,-1,0));break;}
        }
        if(action==0u) {state.y=3;}
      }
    }
    if(workgroupUniformLoad(&action)!=0u) {continue;}
    let chosen=u32(state.x);let source=face(chosen);let sourceDepth=depth(source);
    var low=vec3f(1e30);var high=vec3f(-1e30);var competitor=vec4f(-1,0,0,0);
    for(var position=lane;position<candidateCount;position+=LANE_COUNT) {
      let other=candidateIds[position];
      if(!enabled(other)) {continue;}
      let f=face(other);
      if(other==chosen) {low=min(low,f.detail.xyz);high=max(high,f.detail.xyz);continue;}
      let difference=sourceDepth-depth(f);let fullRange=regionRange(difference);
      if(fullRange.y<=0.0 && (fullRange.x!=0.0 || fullRange.y!=0.0 || source.detail.w<f.detail.w)) {remove(other);continue;}
      var rejected=false;
      for(var e=0u;e<3u;e++) {if(regionRange(f.edges[e].xyz).y<=0.0) {rejected=true;}}
      if(rejected) {remove(other);continue;}
      let start=select(0u,u32(state.w),state.z==i32(other));var overlap=polygon;
      for(var e=start;e<3u && overlap.count>2u;e++) {overlap=clipped(overlap,f.edges[e].xyz);}
      if(overlap.count<3u || area(overlap)==0.0) {remove(other);continue;}
      let overlapRange=localRange(difference,&overlap);
      if(overlapRange.y<=0.0 && (overlapRange.x!=0.0 || overlapRange.y!=0.0 || source.detail.w<f.detail.w)) {remove(other);continue;}
      low=min(low,f.detail.xyz);high=max(high,f.detail.xyz);
      var frontArea=0.0;if(overlapRange.y>0.0) {frontArea=area(clipped(overlap,difference));}
      let candidate=vec4f(f32(other),frontArea,select(0.0,1.0,state.z==i32(other)),f.detail.w);
      if(preferred(candidate,competitor)) {competitor=candidate;}
    }
    colorLow[lane]=vec4f(low,0);colorHigh[lane]=vec4f(high,0);choices[lane]=competitor;
    workgroupBarrier();
    if(lane==0u) {
      var minimum=vec3f(1e30);var maximum=vec3f(-1e30);var selected=vec4f(-1,0,0,0);
      for(var i=0u;i<LANE_COUNT;i++) {minimum=min(minimum,colorLow[i].xyz);maximum=max(maximum,colorHigh[i].xyz);if(preferred(choices[i],selected)) {selected=choices[i];}}
      if(all(minimum==maximum)) {finish(minimum);} else if(selected.x<0.0) {finish(source.detail.xyz);} else {
        let other=u32(selected.x);let f=face(other);let start=select(0u,u32(state.w),state.z==i32(other));let mask=currentMask();
        for(var e=start;e<3u;e++) {
          let plane=f.edges[e].xyz;
          if(regionRange(plane).x<0.0) {split(plane,mask,vec4i(i32(chosen),3,i32(other),i32(e+1u)),without(mask,other),vec4i(i32(chosen),3,-1,0));break;}
        }
        if(action==0u) {
          let difference=sourceDepth-depth(f);let interval=regionRange(difference);
          if(interval.x>=0.0) {push(polygon,without(mask,chosen),vec4i(i32(other),3,-1,0));action=2u;}
          else {split(difference,without(mask,chosen),vec4i(i32(other),3,-1,0),without(mask,other),vec4i(i32(chosen),3,-1,0));}
        }
      }
    }
    workgroupBarrier();
  }
  if(lane==0u) {
    if(regionCount>0u && atomicLoad(&failure)==0u) {atomicStore(&failure,32u);}
    if(abs(conserved-1.0/f32(CELLS))>0.0001/f32(CELLS) && atomicLoad(&failure)==0u) {atomicStore(&failure,33u);}
    output[group.x*2u]=vec4f(result,conserved);
    output[group.x*2u+1u]=vec4f(f32(work),f32(maximumStack),f32(atomicLoad(&failure)),0);
  }
}
@compute @workgroup_size(64)
fn reduceCells(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&reduced)/2u) {return;}
  var sum=vec4f(0);var maximum=vec3f(0);var workSum=0.0;
  for(var cell=0u;cell<CELLS;cell++) {let index=(id.x*CELLS+cell)*2u;sum+=output[index];maximum=max(maximum,output[index+1u].xyz);workSum+=output[index+1u].x;}
  reduced[id.x*2u]=sum;reduced[id.x*2u+1u]=vec4f(maximum,workSum);
}
`
}
