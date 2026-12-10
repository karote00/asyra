import { storageOrientation } from './storage-orientation.js'

const structures = `
struct Parameters {
  matrix:mat4x4f, viewport:vec2f, near:f32, far:f32,
  triangles:u32, capacity:u32, padding:f32, meshes:u32
}
struct Face { corners:vec4f, plane:vec4f, depth:vec4f, color:vec4f, hull:array<vec4f,4> }
struct Clip { points:array<vec4f,8>, count:u32 }
struct Footprint { points:array<vec2f,7>, count:u32 }
struct DrawArguments { indices:u32, instances:atomic<u32>, firstIndex:u32, baseVertex:u32, firstInstance:u32 }
struct Allocation { count:atomic<u32>, overflow:atomic<u32> }
fn edgePlane(a:vec2f,b:vec2f)->vec3f {let d=b-a;return vec3f(-d.y,d.x,d.y*a.x-d.x*a.y);}
fn planeError(a:vec2f,b:vec2f)->f32 {let d=b-a;return 0.00000762939453125*(abs(d.y*a.x)+abs(d.x*a.y)+abs(d.x)+abs(d.y));}
// Source endpoint depths are exact inputs; slope bounds cover the rounded reconstruction.
fn sourceDepthRange(face:Face,origin:vec2f)->vec2f {
  let delta=origin-face.corners.xy;let gradient=face.plane.zw;
  let extent=max(abs(delta),abs(delta+vec2f(1)));
  let error=dot(face.depth.xz,extent)+0.0000019073486328125*(abs(face.color.w)+dot(abs(gradient),extent));
  let value=face.color.w+dot(gradient,delta);
  return vec2f(value+min(0.0,gradient.x)+min(0.0,gradient.y)-error,value+max(0.0,gradient.x)+max(0.0,gradient.y)+error);
}
fn hiddenByCover(face:Face,cover:Face,origin:vec2f)->bool {
  let a=origin-face.corners.xy;let b=origin-cover.corners.xy;
  let ga=face.plane.zw;let gb=cover.plane.zw;
  let ea=max(abs(a),abs(a+vec2f(1)));let eb=max(abs(b),abs(b+vec2f(1)));
  let uncertainty=dot(face.depth.xz,ea)+dot(cover.depth.xz,eb)+0.000003814697265625*(abs(face.color.w)+abs(cover.color.w)+dot(abs(ga),ea)+dot(abs(gb),eb));
  let difference=face.color.w-cover.color.w+dot(ga,a)-dot(gb,b);let slope=ga-gb;
  return difference+min(0.0,slope.x)+min(0.0,slope.y)>uncertainty;
}
fn halfEdge(v:vec2f)->u32 {return select(0u,1u,v.y<0.0 || (v.y==0.0 && v.x<0.0));}
fn clipDepth(source:Clip,sign:f32)->Clip {
  var result:Clip;
  for(var i=0u;i<source.count;i++) {
    let a=source.points[i];let b=source.points[(i+1u)%source.count];
    let da=a.w+sign*a.z;let db=b.w+sign*b.z;
    if(da>=0.0) {result.points[result.count]=a;result.count++;}
    if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {result.points[result.count]=mix(a,b,da/(da-db));result.count++;}
  }
  return result;
}
fn footprint(points:array<vec2f,3>,minimumPadding:f32)->Footprint {
  var magnitude=0.0;var start=0u;
  for(var i=0u;i<3u;i++) {
    magnitude=max(magnitude,max(abs(points[i].x),abs(points[i].y)));
    if(points[i].y<points[start].y || (points[i].y==points[start].y && points[i].x<points[start].x)) {start=i;}
  }
  let padding=minimumPadding+magnitude*0.0000019073486328125;
  let square=array<vec2f,4>(vec2f(-padding,-padding),vec2f(padding,-padding),vec2f(padding,padding),vec2f(-padding,padding));
  var edges:array<vec2f,3>;
  for(var i=0u;i<3u;i++) {edges[i]=points[(start+i+1u)%3u]-points[(start+i)%3u];}
  var result:Footprint;result.count=1u;result.points[0]=points[start]+square[0];
  var i=0u;var j=0u;
  for(var step=0u;step<7u;step++) {
    if(i==3u && j==4u) {break;}
    var a=vec2f(0);var b=vec2f(0);
    if(i<3u) {a=edges[i];} if(j<4u) {b=square[(j+1u)%4u]-square[j];}
    let crossValue=a.x*b.y-a.y*b.x;
    let aligned=i<3u && j<4u && halfEdge(a)==halfEdge(b) && crossValue==0.0;
    let advanceTriangle=i<3u && (j==4u || halfEdge(a)<halfEdge(b) || (halfEdge(a)==halfEdge(b) && crossValue>0.0) || aligned);
    let advanceSquare=j<4u && (!advanceTriangle || aligned);
    if(advanceTriangle) {i++;} if(advanceSquare) {j++;}
    if((i<3u || j<4u) && result.count<7u) {result.points[result.count]=points[(start+i)%3u]+square[j%4u];result.count++;}
  }
  return result;
}
`

export const storageProjectionShader =
  structures +
  storageOrientation +
  `
@group(0) @binding(0) var<uniform> parameters:Parameters;
@group(0) @binding(1) var<storage,read> source:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> faces:array<Face>;
@group(0) @binding(3) var<storage,read_write> visible:array<u32>;
@group(0) @binding(4) var<storage,read_write> drawing:DrawArguments;
@group(0) @binding(5) var<storage,read> owners:array<u32>;
@group(0) @binding(6) var<storage,read_write> eligibility:array<i32>;
@group(0) @binding(7) var<storage,read> meshBounds:array<vec4f>;
@group(0) @binding(8) var<storage,read> sourceEdges:array<u32>;
@group(0) @binding(9) var<storage,read_write> projectedEdges:array<u32>;
@compute @workgroup_size(64)
fn admitMeshes(@builtin(global_invocation_id) invocation:vec3u) {
  let id=invocation.x;if(id>=parameters.meshes) {return;}
  let low=meshBounds[id*2u];let high=meshBounds[id*2u+1u];eligibility[id]=0;
  if(low.w==0.0) {return;}
  let m=parameters.matrix;let plane=vec4f(m[0].z+m[0].w,m[1].z+m[1].w,m[2].z+m[2].w,m[3].z+m[3].w);
  let p=vec4f(select(low.xyz,high.xyz,plane.xyz<vec3f(0)),1);
  let minimum=dot(plane,p);let error=0.0000019073486328125*dot(abs(plane),abs(p));
  if(minimum>error) {eligibility[id]=i32(low.w);}
}
@compute @workgroup_size(64)
fn project(@builtin(global_invocation_id) invocation:vec3u) {
  let triangle=invocation.x;if(triangle>=parameters.triangles) {return;}
  let a=source[triangle*3u];let b=source[triangle*3u+1u];let c=source[triangle*3u+2u];
  var clipped:Clip;clipped.count=3u;
  clipped.points[0]=parameters.matrix*vec4f(a.xyz,1);
  clipped.points[1]=parameters.matrix*vec4f(b.xyz,1);
  clipped.points[2]=parameters.matrix*vec4f(c.xyz,1);
  var uncut=true;
  for(var vertex=0u;vertex<3u;vertex++) {
    let p=clipped.points[vertex];
    if(p.w+p.z<0.0 || p.w-p.z<0.0) {uncut=false;}
  }
  clipped=clipDepth(clipDepth(clipped,1.0),-1.0);
  var retained:array<u32,3>;var count=0u;
  for(var fan=0u;fan<3u;fan++) {
    let id=triangle*3u+fan;var face:Face;
    projectedEdges[id]=7u;
    if(clipped.count<3u || fan>=clipped.count-2u) {faces[id]=face;continue;}
    var q:array<vec3f,3>;
    for(var i=0u;i<3u;i++) {
      let v=clipped.points[select(fan+i,0u,i==0u)];
      q[i]=vec3f((v.x/v.w+1.0)*parameters.viewport.x*0.5,(1.0-v.y/v.w)*parameters.viewport.y*0.5,-1.0/v.w);
    }
    let ab=q[1]-q[0];let ac=q[2]-q[0];let determinant=orientation(q[0].xy,q[1].xy,q[2].xy);
    if(determinant==0.0) {faces[id]=face;continue;}
    let gradient=vec2f(ab.z*ac.y-ac.z*ab.y,ab.x*ac.z-ac.x*ab.z)/determinant;
    let epsilon=0.0000019073486328125;
    let denominatorError=epsilon*(abs(ab.x*ac.y)+abs(ab.y*ac.x));
    let numeratorError=epsilon*vec2f(abs(ab.z*ac.y)+abs(ac.z*ab.y),abs(ab.x*ac.z)+abs(ac.x*ab.z));
    var gradientError=vec2f(1e30);
    if(abs(determinant)>denominatorError) {gradientError=(numeratorError+abs(gradient)*denominatorError)/(abs(determinant)-denominatorError)+epsilon*abs(gradient);}
    var edgeMask=7u;
    if(uncut) {edgeMask=sourceEdges[triangle];}
    if(determinant<0.0) {
      let temporary=q[1];q[1]=q[2];q[2]=temporary;
      edgeMask=((edgeMask&1u)<<2u)|(edgeMask&2u)|((edgeMask&4u)>>2u);
    }
    projectedEdges[id]=edgeMask;
    let bound=footprint(array<vec2f,3>(q[0].xy,q[1].xy,q[2].xy),parameters.padding);
    var low=vec2f(1e30);var high=vec2f(-1e30);
    for(var i=0u;i<bound.count;i++) {low=min(low,bound.points[i]);high=max(high,bound.points[i]);}
    if(any(high<vec2f(0)) || any(low>parameters.viewport)) {faces[id]=face;continue;}
    face.corners=vec4f(q[0].xy,q[1].xy);face.plane=vec4f(q[2].xy,gradient);
    face.depth=vec4f(gradientError.x,min(q[0].z,min(q[1].z,q[2].z)),gradientError.y,f32(bound.count));
    face.color=vec4f(a.w,b.w,c.w,q[0].z);
    face.hull[0]=vec4f(bound.points[0],bound.points[1]);face.hull[1]=vec4f(bound.points[2],bound.points[3]);face.hull[2]=vec4f(bound.points[4],bound.points[5]);face.hull[3]=vec4f(bound.points[6],q[1].z,q[2].z);
    faces[id]=face;
    let direction=eligibility[owners[triangle]];
    if(direction==0 || determinant*f32(direction)<0.0) {retained[count]=id;count++;}
  }
  if(count>0u) {let offset=atomicAdd(&drawing.instances,count);for(var i=0u;i<count;i++) {visible[offset+i]=retained[i];}}
}
`

export const storageAdmissionShader =
  structures +
  `
@group(0) @binding(0) var<uniform> parameters:Parameters;
@group(0) @binding(1) var<storage,read> faces:array<Face>;
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(0) @binding(3) var<storage,read_write> drawing:DrawArguments;
@group(0) @binding(4) var<storage,read_write> rectangles:array<vec4u>;
@group(0) @binding(5) var<storage,read_write> words:array<atomic<u32>>;
@compute @workgroup_size(64)
fn prepare(@builtin(global_invocation_id) invocation:vec3u) {
  if(invocation.x>=atomicLoad(&drawing.instances)) {return;}
  let id=visible[invocation.x];let face=faces[id];var low=parameters.viewport;var high=vec2f(0);
  for(var i=0u;i<u32(face.depth.w);i++) {
    let pair=face.hull[i/2u];let point=select(pair.xy,pair.zw,i%2u==1u);
    low=min(low,point);high=max(high,point);
  }
  let minimum=vec2u(clamp(floor(low)-vec2f(1),vec2f(0),parameters.viewport));
  let maximum=vec2u(clamp(ceil(high)+vec2f(1),vec2f(0),parameters.viewport));
  let size=max(maximum,minimum)-minimum;
  rectangles[id]=vec4u(minimum,size);atomicStore(&words[id],(size.x*size.y+31u)/32u);
}
`

export const storageRasterShader =
  structures +
  `
@group(0) @binding(0) var<uniform> parameters:Parameters;
@group(0) @binding(1) var<storage,read> faces:array<Face>;
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(0) @binding(3) var occluder:texture_depth_2d;
@group(0) @binding(7) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(9) var covering:texture_2d<u32>;
@group(0) @binding(10) var<storage,read_write> admissionWork:array<atomic<u32>>;
override measureAdmission:bool=false;
@group(0) @binding(11) var<storage,read> rectangles:array<vec4u>;
@group(0) @binding(12) var<storage,read> rectangleHeads:array<u32>;
@group(0) @binding(13) var<storage,read> rectangleOffsets:array<u32>;
@group(0) @binding(14) var<storage,read_write> admissionBits:array<atomic<u32>>;
struct VertexOutput { @builtin(position) position:vec4f, @location(0) @interpolate(flat) face:u32, @location(1) @interpolate(flat) rectangle:vec4u, @location(2) @interpolate(flat) wordOffset:u32 }
@vertex fn vertexMain(@builtin(vertex_index) vertex:u32,@builtin(instance_index) instance:u32)->VertexOutput {
  let id=visible[instance];let face=faces[id];let corner=select(vertex,0u,vertex>=u32(face.depth.w));
  let pair=face.hull[corner/2u];let point=select(pair.xy,pair.zw,corner%2u==1u);
  var result:VertexOutput;result.face=id;result.position=vec4f(point.x/parameters.viewport.x*2.0-1.0,1.0-point.y/parameters.viewport.y*2.0,0.5,1);
  result.rectangle=rectangles[id];result.wordOffset=rectangleHeads[id]+rectangleOffsets[id/1024u];
  return result;
}
struct DepthOutput { @builtin(frag_depth) depth:f32, @location(0) source:u32 }
@fragment fn depthMain(vertex:VertexOutput)->DepthOutput {
  let face=faces[vertex.face];let origin=floor(vertex.position.xy);
  let points=array<vec2f,3>(face.corners.xy-origin,face.corners.zw-origin,face.plane.xy-origin);
  for(var i=0u;i<3u;i++) {
    let a=points[i];let b=points[(i+1u)%3u];let plane=edgePlane(a,b);
    if(plane.z+min(0.0,plane.x)+min(0.0,plane.y)<=planeError(a,b)) {discard;}
  }
  let farDepth=sourceDepthRange(face,origin).y;
  if(farDepth>=0.0) {discard;}
  var result:DepthOutput;result.depth=clamp(-farDepth*parameters.near,0.0,1.0);result.source=vertex.face+1u;return result;
}
fn retained(vertex:VertexOutput,stage:u32)->bool {
  if(measureAdmission) {atomicAdd(&admissionWork[stage],1u);}
  let pixel=vec2u(vertex.position.xy);let origin=vec2f(pixel);let face=faces[vertex.face];
  let front=-textureLoad(occluder,vec2i(pixel),0)/parameters.near;
  let minimum=face.depth.y-abs(face.depth.y)*0.00000762939453125;
  if(minimum>front) {return false;}
  let points=array<vec2f,3>(face.corners.xy-origin,face.corners.zw-origin,face.plane.xy-origin);
  for(var i=0u;i<3u;i++) {
    let a=points[i];let b=points[(i+1u)%3u];let plane=edgePlane(a,b);
    if(plane.z+max(0.0,plane.x)+max(0.0,plane.y)<-planeError(a,b)) {return false;}
  }
  if(max(points[0].x,max(points[1].x,points[2].x))<0.0 || min(points[0].x,min(points[1].x,points[2].x))>1.0 || max(points[0].y,max(points[1].y,points[2].y))<0.0 || min(points[0].y,min(points[1].y,points[2].y))>1.0) {return false;}
  let nearDepth=sourceDepthRange(face,origin).x;
  if(max(nearDepth,minimum)>front) {return false;}
  let owner=textureLoad(covering,vec2i(pixel),0).x;
  if(owner!=0u && owner-1u!=vertex.face && hiddenByCover(face,faces[owner-1u],origin)) {return false;}
  return true;
}
fn admissionWord(vertex:VertexOutput)->vec2u {
  let pixel=vec2u(vertex.position.xy);let rectangle=vertex.rectangle;
  if(any(pixel<rectangle.xy) || any(pixel-rectangle.xy>=rectangle.zw)) {return vec2u(0xffffffffu,0u);}
  let local=pixel-rectangle.xy;let bit=local.y*rectangle.z+local.x;
  let words=(rectangle.z*rectangle.w+31u)/32u;
  // Adjacent raster invocations write different words instead of contending on one atomic.
  return vec2u(vertex.wordOffset+bit%words,1u<<(bit/words));
}
@fragment fn countMain(vertex:VertexOutput)->@location(0) f32 {
  if(!retained(vertex,0u)) {discard;}
  let cached=admissionWord(vertex);
  if(cached.x>=arrayLength(&admissionBits)) {atomicAdd(&admissionWork[2],1u);discard;}
  atomicOr(&admissionBits[cached.x],cached.y);
  let pixel=vec2u(vertex.position.xy);let index=pixel.y*u32(parameters.viewport.x)+pixel.x;
  atomicAdd(&counts[index],1u);return 0.0;
}
`

export const storageScatterShader =
  structures +
  `
@group(0) @binding(0) var<uniform> parameters:Parameters;
@group(0) @binding(1) var<storage,read> rectangles:array<vec4u>;
@group(0) @binding(2) var<storage,read> rectangleHeads:array<u32>;
@group(0) @binding(3) var<storage,read> rectangleOffsets:array<u32>;
@group(0) @binding(4) var<uniform> extent:vec4u;
@group(0) @binding(5) var<storage,read> admitted:array<u32>;
@group(0) @binding(6) var<storage,read> heads:array<u32>;
@group(0) @binding(7) var<storage,read> offsets:array<u32>;
@group(0) @binding(8) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(9) var<storage,read_write> nodes:array<u32>;
@compute @workgroup_size(256)
fn scatter(@builtin(global_invocation_id) invocation:vec3u) {
  let word=invocation.x;if(word>=extent.x || extent.y!=0u) {return;}
  var bits=admitted[word];if(bits==0u) {return;}
  let faces=parameters.triangles*3u;var low=0u;var high=(faces+1023u)/1024u;
  while(low<high) {let middle=(low+high)/2u;if(rectangleOffsets[middle]<=word) {low=middle+1u;} else {high=middle;}}
  let block=low-1u;let relative=word-rectangleOffsets[block];low=block*1024u;high=min(low+1024u,faces);
  while(low<high) {let middle=(low+high)/2u;if(rectangleHeads[middle]<=relative) {low=middle+1u;} else {high=middle;}}
  let face=low-1u;let rectangle=rectangles[face];let wordInFace=relative-rectangleHeads[face];
  let words=(rectangle.z*rectangle.w+31u)/32u;
  while(bits!=0u) {
    let bit=firstTrailingBit(bits);bits&=bits-1u;
    let linear=bit*words+wordInFace;
    let pixel=rectangle.xy+vec2u(linear%rectangle.z,linear/rectangle.z);
    let index=pixel.y*u32(parameters.viewport.x)+pixel.x;
    let slot=offsets[index/1024u]+heads[index]+atomicAdd(&counts[index],1u);
    if(slot<parameters.capacity) {nodes[slot]=face;}
  }
}
`

export const storagePrefixShader = `
struct ScanParameters { items:u32, capacity:u32 }
struct Allocation { count:atomic<u32>, overflow:atomic<u32> }
@group(0) @binding(0) var<uniform> parameters:ScanParameters;
@group(0) @binding(1) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(2) var<storage,read_write> heads:array<u32>;
@group(0) @binding(3) var<storage,read_write> offsets:array<u32>;
@group(0) @binding(4) var<storage,read_write> allocation:Allocation;
var<workgroup> scratch:array<u32,4096>;
fn boundedSum(a:u32,b:u32)->u32 {return min(parameters.capacity+1u,a+b);}
@compute @workgroup_size(256)
fn scanPixels(@builtin(local_invocation_index) local:u32,@builtin(workgroup_id) group:vec3u) {
  let pixels=parameters.items;
  for(var i=local;i<1024u;i+=256u) {
    let index=group.x*1024u+i;var value=0u;
    if(index<pixels) {value=atomicLoad(&counts[index]);atomicStore(&counts[index],0u);}
    scratch[i]=min(value,parameters.capacity+1u);
  }
  workgroupBarrier();
  for(var stride=1u;stride<1024u;stride*=2u) {
    for(var i=(local+1u)*stride*2u-1u;i<1024u;i+=256u*stride*2u) {scratch[i]=boundedSum(scratch[i],scratch[i-stride]);}
    workgroupBarrier();
  }
  if(local==0u) {offsets[group.x]=scratch[1023u];scratch[1023u]=0u;}
  workgroupBarrier();
  for(var stride=512u;stride>0u;stride/=2u) {
    for(var i=(local+1u)*stride*2u-1u;i<1024u;i+=256u*stride*2u) {let prior=scratch[i-stride];scratch[i-stride]=scratch[i];scratch[i]=boundedSum(scratch[i],prior);}
    workgroupBarrier();
  }
  for(var i=local;i<1024u;i+=256u) {let index=group.x*1024u+i;if(index<pixels) {heads[index]=scratch[i];}}
}
@compute @workgroup_size(256)
fn scanBlocks(@builtin(local_invocation_index) local:u32) {
  let blocks=(parameters.items+1023u)/1024u;
  for(var i=local;i<4096u;i+=256u) {scratch[i]=0u;if(i<blocks) {scratch[i]=offsets[i];}}
  workgroupBarrier();
  for(var stride=1u;stride<4096u;stride*=2u) {
    for(var i=(local+1u)*stride*2u-1u;i<4096u;i+=256u*stride*2u) {scratch[i]=boundedSum(scratch[i],scratch[i-stride]);}
    workgroupBarrier();
  }
  if(local==0u) {
    let total=scratch[4095u];atomicStore(&allocation.count,total);
    atomicStore(&allocation.overflow,total-min(total,parameters.capacity));scratch[4095u]=0u;
  }
  workgroupBarrier();
  for(var stride=2048u;stride>0u;stride/=2u) {
    for(var i=(local+1u)*stride*2u-1u;i<4096u;i+=256u*stride*2u) {let prior=scratch[i-stride];scratch[i-stride]=scratch[i];scratch[i]=boundedSum(scratch[i],prior);}
    workgroupBarrier();
  }
  for(var i=local;i<blocks;i+=256u) {offsets[i]=scratch[i];}
}
`

export const storageDiagnosticShader =
  structures +
  `
@group(0) @binding(0) var<uniform> parameters:vec4u;
@group(0) @binding(1) var<storage,read> faces:array<Face>;
@group(0) @binding(2) var<storage,read> heads:array<u32>;
@group(0) @binding(3) var<storage,read> nodes:array<u32>;
@group(0) @binding(4) var<storage,read> counts:array<u32>;
@group(0) @binding(5) var<storage,read> offsets:array<u32>;
@group(0) @binding(6) var<storage,read_write> result:array<Face>;
@group(0) @binding(7) var<storage,read> projectedEdges:array<u32>;
@compute @workgroup_size(64)
fn inspect(@builtin(global_invocation_id) invocation:vec3u) {
  let pixel=parameters.x;let index=invocation.x;
  if(index>=counts[pixel]) {return;}
  let id=nodes[offsets[pixel/1024u]+heads[pixel]+index];
  var face=faces[id];face.depth.w=f32(id);face.depth.x=f32(projectedEdges[id]);result[index]=face;
}
`

/** Exact simple-pixel integration; complex visibility remains explicitly unresolved. */
export const storageSimpleShader =
  structures +
  storageOrientation +
  `
struct Integration { statistics:array<atomic<u32>,12>, pixels:array<vec4f> }
@group(0) @binding(0) var<uniform> parameters:Parameters;
@group(0) @binding(1) var<storage,read> faces:array<Face>;
@group(0) @binding(2) var<storage,read> heads:array<u32>;
@group(0) @binding(3) var<storage,read> nodes:array<u32>;
@group(0) @binding(4) var<storage,read> counts:array<u32>;
@group(0) @binding(5) var<storage,read> offsets:array<u32>;
@group(0) @binding(6) var<storage,read> owners:array<u32>;
@group(0) @binding(7) var<storage,read> eligibility:array<i32>;
@group(0) @binding(8) var<storage,read_write> integrated:Integration;
fn pixelArea(face:Face,origin:vec2f)->f32 {
  var polygon:array<vec2f,8>;var temporary:array<vec2f,8>;var count=3u;
  polygon[0]=face.corners.xy-origin;polygon[1]=face.corners.zw-origin;polygon[2]=face.plane.xy-origin;
  for(var axis=0u;axis<2u;axis++) {for(var side=0u;side<2u;side++) {
    var written=0u;let sign=select(1.0,-1.0,side==1u);
    for(var i=0u;i<count;i++) {
      let a=polygon[i];let b=polygon[(i+1u)%count];let da=(a[axis]-f32(side))*sign;let db=(b[axis]-f32(side))*sign;
      if(da>=0.0) {temporary[written]=a;written++;}
      if((da>0.0 && db<0.0)||(da<0.0 && db>0.0)) {var p=mix(a,b,da/(da-db));p[axis]=f32(side);temporary[written]=p;written++;}
    }
    count=written;for(var i=0u;i<count;i++) {polygon[i]=temporary[i];}
  }}
  var area=0.0;for(var i=1u;i+1u<count;i++) {let a=polygon[i]-polygon[0];let b=polygon[i+1u]-polygon[0];area+=a.x*b.y-a.y*b.x;}
  return abs(area)*0.5;
}
fn coversPixel(face:Face,origin:vec2f)->bool {
  let points=array<vec2f,3>(face.corners.xy,face.corners.zw,face.plane.xy);
  for(var corner=0u;corner<4u;corner++) {
    let p=origin+vec2f(f32(corner%2u),f32(corner/2u));
    for(var edge=0u;edge<3u;edge++) {if(orientationSign(points[edge],points[(edge+1u)%3u],p)<0.0) {return false;}}
  }return true;
}
var<workgroup> localStatistics:array<atomic<u32>,12>;
fn integratePixel(pixel:u32) {
  let width=u32(parameters.viewport.x);
  let count=counts[pixel];var kind=0u;var result=vec3f(1);
  if(count>0u) {
    let start=heads[pixel]+offsets[pixel/1024u];let first=nodes[start];let owner=owners[first/3u];let color=faces[first].color.xyz;
    kind=select(2u,1u,count==1u);
    if(count>1u && eligibility[owner]==0) {kind=3u;}
    for(var i=1u;i<count && kind<3u;i++) {
      let id=nodes[start+i];if(owners[id/3u]!=owner || any(faces[id].color.xyz!=color)) {kind=3u;}
    }
    let origin=vec2f(f32(pixel%width),f32(pixel/width));
    if(kind==3u) {
      var uniform=true;var covered=false;
      for(var i=0u;i<count && uniform;i++) {
        let face=faces[nodes[start+i]];uniform=all(face.color.xyz==color);
        if(!covered && uniform) {covered=coversPixel(face,origin);}
      }
      if(uniform && covered) {kind=5u;result=color;}
    }
    if(kind<3u) {
      var area=0.0;var rounding=0.0;
      for(var i=0u;i<count;i++) {let value=pixelArea(faces[nodes[start+i]],origin)-rounding;let sum=area+value;rounding=(sum-area)-value;area=sum;}
      if(area<0.0 || area>1.0001) {kind=4u;} else {result=mix(vec3f(1),color,clamp(area,0.0,1.0));}
      atomicAdd(&localStatistics[7],count);
    }
  }
  atomicAdd(&localStatistics[select(kind,8u,kind==5u)],1u);
  atomicAdd(&localStatistics[select(5u,6u,kind==3u || kind==4u)],count);
  integrated.pixels[pixel]=vec4f(result,select(f32(kind),2.0-f32(kind),kind==3u || kind==4u));
}
@compute @workgroup_size(64)
fn integrate(@builtin(global_invocation_id) invocation:vec3u,@builtin(local_invocation_index) lane:u32) {
  if(lane<12u) {atomicStore(&localStatistics[lane],0u);}
  workgroupBarrier();
  if(invocation.x<u32(parameters.viewport.x)*u32(parameters.viewport.y)) {integratePixel(invocation.x);}
  workgroupBarrier();
  if(lane<12u) {let value=atomicLoad(&localStatistics[lane]);if(value>0u) {atomicAdd(&integrated.statistics[lane],value);}}
}
`
