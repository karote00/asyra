import * as THREE from 'three'
import {
  installTriangleDepth,
  prepareTriangleDepth
} from '../../spatial/triangle-depth.js'

const projectionData = `
precision highp float;
precision highp int;
uniform highp sampler2D projectedCorners,projectedPlane,projectedColor;
uniform int triangleWidth;
uniform vec2 viewport;
vec4 fetchFace(sampler2D source,int id) { return texelFetch(source,ivec2(id%triangleWidth,id/triangleWidth),0); }
bool projectedFace(int id,out vec2 p[3],out vec3 depth) {
  vec4 a=fetchFace(projectedCorners,id),b=fetchFace(projectedPlane,id),c=fetchFace(projectedColor,id);
  p[0]=a.xy; p[1]=a.zw; p[2]=b.xy; depth=vec3(b.zw,c.x);
  return any(notEqual(a.xy,a.zw));
}
vec3 edgePlane(vec2 a,vec2 b) { vec2 d=b-a; return vec3(-d.y,d.x,d.y*a.x-d.x*a.y); }
float planeError(vec2 a,vec2 b) {
  vec2 d=b-a;
  return 0.00000762939453125*(abs(d.y*a.x)+abs(d.x*a.y)+abs(d.x)+abs(d.y));
}
float depthError(vec3 plane,vec2 point) {
  return 0.00000762939453125*dot(abs(plane),vec3(abs(point)+1.0,1.0));
}
`

const fullPixelVertex = `
flat out int firstFan;
void main() {
  firstFan=(gl_VertexID/3)*3;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}
`

const fullPixelFragment =
  projectionData +
  `
flat in int firstFan;
out vec4 outputColor;
void main() {
  vec2 origin=floor(gl_FragCoord.xy);
  for(int fan=0;fan<3;fan++) {
    vec2 p[3];vec3 depth;
    if(!projectedFace(firstFan+fan,p,depth)) continue;
    bool complete=true;
    for(int edge=0;edge<3;edge++) {
      vec2 a=p[edge]-origin,b=p[(edge+1)%3]-origin;
      vec3 plane=edgePlane(a,b);
      if(plane.z+min(0.0,plane.x)+min(0.0,plane.y)<=planeError(a,b)) complete=false;
    }
    if(!complete) continue;
    float maximum=dot(depth,vec3(origin,1.0))+max(0.0,depth.x)+max(0.0,depth.y);
    // This is a conservative work-culling depth bound, never visible geometry.
    gl_FragDepth=clamp((maximum+depthError(depth,origin))*0.5+0.5,0.0,1.0);
    outputColor=vec4(0.0); return;
  }
  discard;
}
`

const maskVertex =
  projectionData +
  `
flat out int faceId;
void main() {
  faceId=gl_InstanceID;
  vec2 p[3];vec3 depth;
  if(!projectedFace(faceId,p,depth)) { gl_Position=vec4(2,2,2,1); return; }
  vec2 low=min(p[0],min(p[1],p[2])),high=max(p[0],max(p[1],p[2]));
  low=max(vec2(0.0),floor(low)-1.0);high=min(viewport,ceil(high)+1.0);
  float closest=min(dot(depth,vec3(p[0],1.0)),min(dot(depth,vec3(p[1],1.0)),dot(depth,vec3(p[2],1.0))));
  float error=max(depthError(depth,p[0]),max(depthError(depth,p[1]),depthError(depth,p[2])));
  vec2 pixel=mix(low,high,position.xy*0.5+0.5);
  gl_Position=vec4(pixel/viewport*2.0-1.0,clamp(closest-error,-1.0,1.0),1.0);
}
`

const maskFragment =
  projectionData +
  `
flat in int faceId;
out vec4 outputColor;
void main() {
  vec2 p[3];vec3 depth;
  if(!projectedFace(faceId,p,depth)) discard;
  vec2 origin=floor(gl_FragCoord.xy);
  bool complete=true;
  for(int edge=0;edge<3;edge++) {
    vec2 a=p[edge]-origin,b=p[(edge+1)%3]-origin;
    vec3 plane=edgePlane(a,b);float error=planeError(a,b);
    if(plane.z+max(0.0,plane.x)+max(0.0,plane.y)<-error) discard;
    if(plane.z+min(0.0,plane.x)+min(0.0,plane.y)<=error) complete=false;
  }
  if(complete) discard;
  outputColor=vec4(1.0);
}
`

/** Test-only conservative coverage-work mask, retaining source buffers across cameras. */
export function createCoverageMask(
  triangles: Float32Array,
  uniforms: Record<string, THREE.IUniform>
) {
  const positions = new Float32Array((triangles.length / 4) * 3)
  const colors = new Float32Array(positions.length)

  for (let i = 0; i < triangles.length / 12; i++) {
    for (let vertex = 0; vertex < 3; vertex++) {
      positions.set(
        triangles.subarray(i * 12 + vertex * 4, i * 12 + vertex * 4 + 3),
        i * 9 + vertex * 3
      )
      colors.set(
        [triangles[i * 12 + 3], triangles[i * 12 + 7], triangles[i * 12 + 11]],
        i * 9 + vertex * 3
      )
    }
  }

  const source = new THREE.BufferGeometry()

  source.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  source.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const geometry = prepareTriangleDepth(source)
  const baseMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide
  })

  installTriangleDepth(baseMaterial)
  const depthMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: fullPixelVertex,
    fragmentShader: fullPixelFragment,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide
  })
  const maskMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: maskVertex,
    fragmentShader: maskFragment,
    colorWrite: false,
    depthWrite: false,
    depthTest: true,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp
  })
  const quad = new THREE.PlaneGeometry(2, 2)
  const maskGeometry = new THREE.InstancedBufferGeometry()

  maskGeometry.setIndex(quad.index)
  maskGeometry.setAttribute('position', quad.getAttribute('position'))
  maskGeometry.instanceCount = triangles.length / 4
  const scenes = [new THREE.Scene(), new THREE.Scene(), new THREE.Scene()]

  for (const [i, material] of [
    baseMaterial,
    depthMaterial,
    maskMaterial
  ].entries()) {
    const mesh = new THREE.Mesh(i === 2 ? maskGeometry : geometry, material)

    mesh.frustumCulled = false
    scenes[i].add(mesh)
  }

  const screenCamera = new THREE.Camera()

  return {
    render(
      renderer: THREE.WebGLRenderer,
      target: THREE.WebGLRenderTarget,
      camera: THREE.Camera
    ) {
      renderer.setRenderTarget(target)
      renderer.setScissorTest(false)
      renderer.autoClear = false
      renderer.setClearColor(0xffffff, 1)
      renderer.clear(true, true, true)
      renderer.render(scenes[0], camera)
      const baseDraws = renderer.info.render.calls

      renderer.clearDepth()
      renderer.render(scenes[1], camera)
      const depthDraws = renderer.info.render.calls

      renderer.render(scenes[2], screenCamera)

      return baseDraws + depthDraws + renderer.info.render.calls
    },

    dispose() {
      baseMaterial.dispose()
      depthMaterial.dispose()
      maskMaterial.dispose()
      geometry.dispose()
      maskGeometry.dispose()
      quad.dispose()
    }
  }
}
