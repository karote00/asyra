import * as THREE from 'three'

const data = `
precision highp float;
precision highp int;
uniform highp sampler2D projectedCorners,projectedPlane,projectedColor,projectedHull0,projectedHull1,projectedHull2,projectedHull3;
uniform int triangleWidth,triangleCount;
uniform vec2 viewport;
uniform float cameraNear,cameraFar;
vec4 fetchFace(sampler2D source,int id) {return texelFetch(source,ivec2(id%triangleWidth,id/triangleWidth),0);}
bool projectedFace(int id,out vec2 p[3],out vec3 depth) {
  vec4 a=fetchFace(projectedCorners,id);
  if(all(equal(a.xy,a.zw))) return false;
  vec4 b=fetchFace(projectedPlane,id),c=fetchFace(projectedColor,id);
  p[0]=a.xy;p[1]=a.zw;p[2]=b.xy;depth=vec3(b.zw,c.x);
  return any(notEqual(a.xy,a.zw));
}
vec3 edgePlane(vec2 a,vec2 b) {vec2 d=b-a;return vec3(-d.y,d.x,d.y*a.x-d.x*a.y);}
float planeError(vec2 a,vec2 b) {vec2 d=b-a;return 0.00000762939453125*(abs(d.y*a.x)+abs(d.x*a.y)+abs(d.x)+abs(d.y));}
float depthError(vec3 plane,vec2 point) {return 0.00000762939453125*dot(abs(plane),vec3(abs(point)+1.0,1.0));}
`
const vertex =
  data +
  `
flat out int faceId;
void main() {
  int local=int(position.x)%7;faceId=gl_InstanceID*3+int(position.x)/7;
  vec4 last=fetchFace(projectedHull3,faceId);
  if(last.z<3.0) {gl_Position=vec4(2,2,2,1);return;}
  if(local>=int(last.z)) local=0;
  vec4 pair=local<2?fetchFace(projectedHull0,faceId):local<4?fetchFace(projectedHull1,faceId):local<6?fetchFace(projectedHull2,faceId):last;
  vec2 pixel=local%2==0?pair.xy:pair.zw;
  gl_Position=vec4(pixel/viewport*2.0-1.0,0.0,1.0);
}
`
const depthFragment =
  data +
  `
flat in int faceId;
out vec4 outputColor;
void main() {
  vec2 p[3];vec3 depth;if(!projectedFace(faceId,p,depth)) discard;
  vec2 origin=floor(gl_FragCoord.xy);
  for(int edge=0;edge<3;edge++) {
    vec2 a=p[edge]-origin,b=p[(edge+1)%3]-origin;vec3 plane=edgePlane(a,b);
    if(plane.z+min(0.0,plane.x)+min(0.0,plane.y)<=planeError(a,b)) discard;
  }
  float far=dot(depth,vec3(origin,1))+max(0.0,depth.x)+max(0.0,depth.y)+depthError(depth,origin);
  if(far>=0.0) discard;
  gl_FragDepth=clamp(log2(-1.0/(far*cameraNear))/log2(cameraFar/cameraNear),0.0,1.0);
  outputColor=vec4(far,0,0,1);
}
`
const queryFragment =
  data +
  `
uniform highp sampler2D fullPixelDepth;
uniform highp sampler2DArray previousIds;
uniform int peel;
flat in int faceId;
out vec4 outputColor;
void main() {
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  if(peel>0) {
    float previous=texelFetch(previousIds,ivec3(pixel,(peel-1)/2),0)[faceId%4];
    if(previous==1.0 || faceId+1<=int(round(previous*(float(triangleCount)*3.0+1.0)))) discard;
  }
  float sourceNear=fetchFace(projectedHull3,faceId).w;
  float sourceBound=sourceNear-abs(sourceNear)*0.00000762939453125;
  float frontBound=texelFetch(fullPixelDepth,pixel,0).r;
  if(sourceBound>frontBound) discard;
  vec2 p[3];vec3 depth;if(!projectedFace(faceId,p,depth)) discard;
  vec2 origin=vec2(pixel);
  for(int edge=0;edge<3;edge++) {
    vec2 a=p[edge]-origin,b=p[(edge+1)%3]-origin;vec3 plane=edgePlane(a,b);
    if(plane.z+max(0.0,plane.x)+max(0.0,plane.y)<-planeError(a,b)) discard;
  }
  if(max(p[0].x,max(p[1].x,p[2].x))<origin.x || min(p[0].x,min(p[1].x,p[2].x))>origin.x+1.0 ||
     max(p[0].y,max(p[1].y,p[2].y))<origin.y || min(p[0].y,min(p[1].y,p[2].y))>origin.y+1.0) discard;
  float near=dot(depth,vec3(origin,1))+min(0.0,depth.x)+min(0.0,depth.y)-depthError(depth,origin);
  if(max(near,sourceBound)>frontBound) discard;
  vec4 result=vec4(1.0);result[faceId%4]=(float(faceId)+1.0)/(float(triangleCount)*3.0+1.0);outputColor=result;
}
`

/** Test-only exact candidate discovery via conservative raster bounds and ID peeling. */
export function createRasterVisibility(
  width: number,
  height: number,
  uniforms: Record<string, THREE.IUniform>,
  capacity = 32
) {
  if (capacity % 4 !== 0) {
    throw new Error(
      'Raster query capacity must contain complete residue channels'
    )
  }

  const peels = capacity / 4
  const options = {
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false
  }
  const depth = new THREE.WebGLRenderTarget(width, height, {
    ...options,
    depthBuffer: true,
    format: THREE.RedFormat
  })
  const ids = [
    new THREE.WebGLArrayRenderTarget(
      width,
      height,
      Math.ceil((peels + 1) / 2),
      options
    ),
    new THREE.WebGLArrayRenderTarget(
      width,
      height,
      Math.ceil((peels + 1) / 2),
      options
    )
  ]
  const local = {
    ...uniforms,
    fullPixelDepth: { value: depth.texture },
    previousIds: { value: ids[1].texture },
    peel: { value: 0 }
  }
  const materials = [depthFragment, queryFragment].map(
    (fragmentShader) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: local,
        vertexShader: vertex,
        fragmentShader,
        depthTest: true,
        depthWrite: true
      })
  )

  materials[1].depthTest = false
  materials[1].depthWrite = false
  materials[1].blending = THREE.CustomBlending
  materials[1].blendEquation = THREE.MinEquation
  materials[1].blendSrc = THREE.OneFactor
  materials[1].blendDst = THREE.OneFactor
  materials[1].blendEquationAlpha = THREE.MinEquation
  materials[1].blendSrcAlpha = THREE.OneFactor
  materials[1].blendDstAlpha = THREE.OneFactor
  materials[1].transparent = true
  const geometry = new THREE.InstancedBufferGeometry()
  const vertices = new Float32Array(21 * 3),
    indices: number[] = []

  for (let i = 0; i < 21; i++) {
    vertices[i * 3] = i
  }

  for (let fan = 0; fan < 3; fan++) {
    for (let i = 1; i < 6; i++) {
      indices.push(fan * 7, fan * 7 + i, fan * 7 + i + 1)
    }
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.instanceCount = uniforms.triangleCount.value
  const scene = new THREE.Scene(),
    camera = new THREE.Camera(),
    mesh = new THREE.Mesh(geometry, materials[0])

  mesh.frustumCulled = false
  scene.add(mesh)

  return {
    primitiveInstances: geometry.instanceCount,
    even: ids[0].texture,
    odd: ids[1].texture,

    render(renderer: THREE.WebGLRenderer) {
      if (!renderer.getContext().getExtension('EXT_float_blend')) {
        throw new Error(
          'Float MIN blending is required for parallel raster query'
        )
      }

      renderer.autoClear = false
      renderer.setScissorTest(false)
      renderer.setRenderTarget(depth)
      renderer.setClearColor(0xffffff, 1)
      renderer.clear()
      mesh.material = materials[0]
      renderer.render(scene, camera)
      renderer.setClearColor(0xffffff, 1)
      mesh.material = materials[1]
      for (let peel = 0; peel <= peels; peel++) {
        local.peel.value = peel
        local.previousIds.value = ids[(peel + 1) % 2].texture
        renderer.setRenderTarget(ids[peel % 2], Math.floor(peel / 2))
        renderer.clear()
        renderer.render(scene, camera)
      }

      return peels + 2
    },

    measureWork(renderer: THREE.WebGLRenderer) {
      const target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.FloatType,
        format: THREE.RedFormat,
        depthBuffer: false
      })
      const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: local,
        vertexShader: vertex,
        fragmentShader:
          'out vec4 outputColor;void main(){outputColor=vec4(1,0,0,1);}',
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor
      })
      const previous = mesh.material

      try {
        mesh.material = material
        renderer.setRenderTarget(target)
        renderer.setClearColor(0, 0)
        renderer.clear()
        renderer.render(scene, camera)
        const pixels = new Float32Array(width * height)

        renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)

        return pixels.reduce((sum, value) => sum + value, 0)
      } finally {
        mesh.material = previous
        material.dispose()
        target.dispose()
      }
    },

    dispose() {
      depth.dispose()
      ids.forEach((target) => target.dispose())
      materials.forEach((material) => material.dispose())
      geometry.dispose()
    }
  }
}

export function withRasterVisibility(fragment: string, capacity = 32) {
  const start = fragment.indexOf('  mat4 rows=transpose(viewProjection);')
  let end = fragment.indexOf('  if (total == 0)', start)

  if (end < 0) {
    end = fragment.indexOf('outputColor=vec4(vec3(float(total)', start)
  }

  if (start < 0 || end < 0) {
    throw new Error('Missing visibility query owner')
  }

  return (
    fragment.slice(0, start) +
    `
  int pixelFaces[128],total=0;
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  for(int layer=0;layer<=${capacity / 4};layer++) {
    vec4 encoded=layer%2==0?texelFetch(queryEven,ivec3(pixel,layer/2),0):texelFetch(queryOdd,ivec3(pixel,layer/2),0);
    if(all(equal(encoded,vec4(1.0)))) break;
    for(int channel=0;channel<4;channel++) {
      if(encoded[channel]==1.0) continue;
      if(layer==${capacity / 4}) {outputColor=vec4(1,0,1,-41);return;}
      pixelFaces[total++]=int(round(encoded[channel]*(float(triangleCount)*3.0+1.0)))-1;
    }
  }
` +
    fragment.slice(end)
  )
}

export const rasterVisibilityUniforms =
  'uniform highp sampler2DArray queryEven,queryOdd;\nuniform int triangleCount;\n'
