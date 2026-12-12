/** Test-only GPU projection, once per source triangle/fan and camera. */
export const visibilityProjectionFragment = `
precision highp float;
precision highp int;
uniform highp sampler2D triangles;
uniform mat4 viewProjection;
uniform vec2 viewport;
uniform bool reciprocalDepth;
uniform int triangleWidth, triangleCount;
layout(location=0) out vec4 corners;
layout(location=1) out vec4 plane;
layout(location=2) out vec4 color;
#if RASTER_QUERY
layout(location=3) out vec4 hull0;
layout(location=4) out vec4 hull1;
layout(location=5) out vec4 hull2;
layout(location=6) out vec4 hull3;
uniform float rasterPadding;
int edgeHalf(vec2 v) {return v.y<0.0 || (v.y==0.0 && v.x<0.0)?1:0;}
void footprint(vec2 p[3]) {
  float magnitude=max(max(abs(p[0].x),abs(p[0].y)),max(max(abs(p[1].x),abs(p[1].y)),max(abs(p[2].x),abs(p[2].y))));
  float padding=rasterPadding+magnitude*0.0000019073486328125;
  int start=0;
  for(int k=1;k<3;k++) if(p[k].y<p[start].y || (p[k].y==p[start].y && p[k].x<p[start].x)) start=k;
  vec2 edges[3];for(int k=0;k<3;k++) edges[k]=p[(start+k+1)%3]-p[(start+k)%3];
  vec2 square[4];square[0]=vec2(-padding,-padding);square[1]=vec2(padding,-padding);square[2]=vec2(padding,padding);square[3]=vec2(-padding,padding);
  vec2 result[7];for(int k=0;k<7;k++) result[k]=vec2(0);
  int i=0,j=0,count=1;result[0]=p[start]+square[0];
  for(int step=0;step<7;step++) {
    if(i==3 && j==4) break;
    vec2 a=vec2(0),b=vec2(0);if(i<3) a=edges[i];if(j<4) b=square[(j+1)%4]-square[j];
    float crossValue=a.x*b.y-a.y*b.x;
    bool aligned=i<3 && j<4 && edgeHalf(a)==edgeHalf(b) && crossValue==0.0;
    bool advanceTriangle=i<3 && (j==4 || edgeHalf(a)<edgeHalf(b) || (edgeHalf(a)==edgeHalf(b) && crossValue>0.0) || aligned);
    bool advanceSquare=j<4 && (!advanceTriangle || aligned);
    if(advanceTriangle)i++;if(advanceSquare)j++;
    if((i<3 || j<4) && count<7) result[count++]=p[(start+i)%3]+square[j%4];
  }
  hull0=vec4(result[0],result[1]);hull1=vec4(result[2],result[3]);hull2=vec4(result[4],result[5]);hull3=vec4(result[6],float(count),0);
}
#endif
vec4 data(int i) { return texelFetch(triangles, ivec2(i % triangleWidth, i / triangleWidth), 0); }
void clipDepth(inout vec4 points[8], inout int count, float sign) {
  vec4 result[8]; int length=0;
  for(int i=0;i<count;i++) {
    vec4 a=points[i],b=points[(i+1)%count];
    float da=a.w+sign*a.z,db=b.w+sign*b.z;
    if(da>=0.0) result[length++]=a;
    if((da>0.0 && db<0.0) || (da<0.0 && db>0.0)) result[length++]=mix(a,b,da/(da-db));
  }
  count=length;
  for(int i=0;i<length;i++) points[i]=result[i];
}
void main() {
  corners=vec4(0.0); plane=vec4(0.0); color=vec4(0.0);
#if RASTER_QUERY
  hull0=vec4(0);hull1=vec4(0);hull2=vec4(0);hull3=vec4(0);
#endif
  int id=int(gl_FragCoord.y)*triangleWidth+int(gl_FragCoord.x);
  int triangle=id/3,fan=id%3;
  if(triangle>=triangleCount) return;
  vec4 a=data(triangle*3),b=data(triangle*3+1),c=data(triangle*3+2);
  vec4 points[8]; int count=3;
  points[0]=viewProjection*vec4(a.xyz,1.0);
  points[1]=viewProjection*vec4(b.xyz,1.0);
  points[2]=viewProjection*vec4(c.xyz,1.0);
  clipDepth(points,count,1.0); clipDepth(points,count,-1.0);

  if(count<3 || fan>=count-2) return;
  vec3 q[3];
  for(int i=0;i<3;i++) {
    vec4 v=points[i==0?0:fan+i];
    q[i]=vec3((v.xy/v.w+1.0)*viewport*0.5,reciprocalDepth ? -1.0/v.w : v.z/v.w);
  }
  vec3 ab=q[1]-q[0],ac=q[2]-q[0];
  float determinant=ab.x*ac.y-ab.y*ac.x;
  if(determinant==0.0) return;
  vec2 gradient=vec2(ab.z*ac.y-ac.z*ab.y,ab.x*ac.z-ac.x*ab.z)/determinant;
  corners=vec4(q[0].xy,q[determinant>0.0?1:2].xy);
  plane=vec4(q[determinant>0.0?2:1].xy,gradient);
  color=vec4(q[0].z-dot(gradient,q[0].xy),a.w,b.w,c.w);
#if RASTER_QUERY
  vec2 p[3];p[0]=corners.xy;p[1]=corners.zw;p[2]=plane.xy;footprint(p);
  hull3.w=min(q[0].z,min(q[1].z,q[2].z));
#endif
}
`
