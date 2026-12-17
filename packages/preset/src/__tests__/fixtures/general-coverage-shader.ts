/** Test-only exact polygon subtraction. Overflow is a failed pixel, never a fallback. */
export const generalCoverageFragment = `
precision highp float;
precision highp int;
uniform highp sampler2D triangles;
uniform highp usampler2D headers;
uniform highp usampler2D references;
uniform int triangleWidth;
uniform int referenceWidth;
uniform int tileSize;
uniform vec3 background;
out vec4 outputColor;
bool failed = false;
int clipWork = 0;
vec4 data(int i) { return texelFetch(triangles, ivec2(i % triangleWidth, i / triangleWidth), 0); }
int reference(int i) { return int(texelFetch(references, ivec2(i % referenceWidth, i / referenceWidth), 0).r); }
void face(int id, out vec2 p[3], out vec3 depth, out vec3 color) {
  vec4 a = data(id * 3), b = data(id * 3 + 1), c = data(id * 3 + 2);
  vec2 origin = floor(gl_FragCoord.xy);
  p[0] = a.xy - origin; p[1] = a.zw - origin; p[2] = b.xy - origin;
  depth = vec3(b.zw, c.x + dot(b.zw, origin)); color = c.yzw;
}
float area(vec2 polygon[16], int count) {
  float result = 0.0;
  for (int i = 0; i < count; i++) {
    vec2 a = polygon[i], b = polygon[(i + 1) % count];
    result += a.x * b.y - a.y * b.x;
  }
  return abs(result) * 0.5;
}
void clip(inout vec2 polygon[16], inout int count, vec3 plane) {
  if (++clipWork > 512) { failed = true; count = 0; return; }
  vec2 result[16]; int length = 0;
  for (int i = 0; i < count; i++) {
    vec2 a = polygon[i], b = polygon[(i + 1) % count];
    float da = dot(plane, vec3(a, 1.0)), db = dot(plane, vec3(b, 1.0));
    if (da >= 0.0) { if (length >= 16) { failed = true; return; } result[length++] = a; }
    if ((da > 0.0 && db < 0.0) || (da < 0.0 && db > 0.0)) { if (length >= 16) { failed = true; return; } result[length++] = mix(a, b, da / (da - db)); }
  }
  count = length;
  for (int i = 0; i < length; i++) polygon[i] = result[i];
}
vec3 edgePlane(vec2 a, vec2 b) { vec2 d = b - a; return vec3(-d.y, d.x, d.y * a.x - d.x * a.y); }
void main() {
  uvec2 header = texelFetch(headers, ivec2(floor(gl_FragCoord.xy) / float(tileSize)), 0).rg;
  int offset = int(header.r), tileCount = int(header.g), total = 0;
  int pixelFaces[128];
  if (tileCount > 512) { outputColor = vec4(1.0, 0.0, 1.0, -1.0); return; }
  for (int i = 0; i < tileCount; i++) {
    int id = reference(offset + i); vec2 p[3]; vec3 depth, color; face(id, p, depth, color);
    bool intersects = true;
    if (max(p[0].x, max(p[1].x, p[2].x)) < 0.0 || min(p[0].x, min(p[1].x, p[2].x)) > 1.0 || max(p[0].y, max(p[1].y, p[2].y)) < 0.0 || min(p[0].y, min(p[1].y, p[2].y)) > 1.0) intersects = false;
    for (int edge = 0; edge < 3; edge++) {
      vec3 plane = edgePlane(p[edge], p[(edge + 1) % 3]);
      if (plane.z + max(0.0, plane.x) + max(0.0, plane.y) < 0.0) intersects = false;
    }
    if (intersects) {
      if (total >= 128) { outputColor = vec4(1.0, 0.0, 1.0, -1.0); return; }
      pixelFaces[total++] = id;
    }
  }
  if (total == 0) { outputColor = vec4(background, 1.0); return; }
  // Work guard prevents one pathological tile from hanging the GPU.
  if (total > 128) { outputColor = vec4(1.0, 0.0, 1.0, -1.0); return; }
  // A full pixel may bypass polygon partitioning only if its surface is in front
  // at every corner of every possible competing depth plane.
  int front = -1; float closest = 1e30; vec3 frontDepth, frontColor;
  for (int i = 0; i < total; i++) {
    int id = pixelFaces[i]; vec2 p[3]; vec3 depth, color;
    face(id, p, depth, color);
    bool complete = true;
    for (int edge = 0; edge < 3; edge++) {
      vec3 plane = edgePlane(p[edge], p[(edge + 1) % 3]);
      if (plane.z + min(0.0, plane.x) + min(0.0, plane.y) < 0.0) complete = false;
    }
    float z = dot(depth, vec3(0.5, 0.5, 1.0));
    if (complete && z < closest) { front = id; closest = z; frontDepth = depth; frontColor = color; }
  }
  if (front >= 0) {
    bool visible = true;
    for (int i = 0; i < total; i++) {
      int id = pixelFaces[i]; if (id == front) continue;
      vec2 p[3]; vec3 depth, color; face(id, p, depth, color);
      if (max(p[0].x, max(p[1].x, p[2].x)) < 0.0 || min(p[0].x, min(p[1].x, p[2].x)) > 1.0 || max(p[0].y, max(p[1].y, p[2].y)) < 0.0 || min(p[0].y, min(p[1].y, p[2].y)) > 1.0) continue;
      vec3 difference = depth - frontDepth;
      if (difference.z + min(0.0, difference.x) + min(0.0, difference.y) < 0.0 || (all(equal(difference, vec3(0.0))) && id < front)) visible = false;
    }
    if (visible) { outputColor = vec4(frontColor, 1.0); return; }
    int retained = 0;
    for (int i = 0; i < total; i++) {
      int id = pixelFaces[i]; vec2 p[3]; vec3 depth, color; face(id, p, depth, color);
      vec3 difference = depth - frontDepth;
      bool hidden = difference.z + min(0.0, difference.x) + min(0.0, difference.y) > 0.0 || (all(equal(difference, vec3(0.0))) && id > front);
      if (id == front || !hidden) pixelFaces[retained++] = id;
    }
    total = retained;
  }
  // Resolve likely foreground masks first. This changes work order only:
  // actual visibility still uses the complete relative depth half-plane.
  float order[128];
  for (int i = 0; i < total; i++) {
    int id = pixelFaces[i]; vec2 p[3]; vec3 depth, color;
    face(id, p, depth, color);
    float key = dot(depth, vec3(0.5, 0.5, 1.0));
    int j = i;
    while (j > 0 && order[j - 1] > key) {
      order[j] = order[j - 1]; pixelFaces[j] = pixelFaces[j - 1]; j--;
    }
    order[j] = key; pixelFaces[j] = id;
  }
  vec3 colorSum = vec3(0.0); float coverage = 0.0;
  for (int subject = 0; subject < total && !failed; subject++) {
    int id = pixelFaces[subject];
    vec2 p[3]; vec3 depth, color;
    face(id, p, depth, color);
    vec2 polygon[16];
    polygon[0] = vec2(0.0); polygon[1] = vec2(1.0, 0.0); polygon[2] = vec2(1.0); polygon[3] = vec2(0.0, 1.0);
    int count = 4;
    for (int edge = 0; edge < 3; edge++) clip(polygon, count, edgePlane(p[edge], p[(edge + 1) % 3]));
    if (area(polygon, count) == 0.0) continue;
    vec2 stack[384]; int sizes[24]; int nextCover[24]; int stackSize = 1;
    for (int i = 0; i < count; i++) stack[i] = polygon[i];
    sizes[0] = count; nextCover[0] = 0;
    int iterations = 0;
    while (stackSize > 0 && !failed) {
      if (++iterations > 4096) { failed = true; break; }
      stackSize--;
      count = sizes[stackSize]; int start = nextCover[stackSize];
      for (int i = 0; i < count; i++) polygon[i] = stack[stackSize * 16 + i];
      bool partitioned = false;
      for (int other = start; other < total; other++) {
        int coverId = pixelFaces[other];
        if (coverId == id) continue;
        vec2 q[3]; vec3 coverDepth, coverColor;
        face(coverId, q, coverDepth, coverColor);
        if (max(q[0].x, max(q[1].x, q[2].x)) < 0.0 || min(q[0].x, min(q[1].x, q[2].x)) > 1.0 || max(q[0].y, max(q[1].y, q[2].y)) < 0.0 || min(q[0].y, min(q[1].y, q[2].y)) > 1.0) continue;
        vec3 difference = depth - coverDepth;
        if (all(equal(difference, vec3(0.0)))) {
          if (coverId > id) continue;
          difference = vec3(0.0, 0.0, 1.0);
        }
        // Reject a disjoint mask before partitioning the remaining polygon.
        // Boundary-only contact has zero area. This is a geometric proof, not
        // a sample/depth approximation or a minimum-feature threshold.
        bool disjoint = false;
        int crossingPlanes = 0;
        for (int edge = 0; edge < 4; edge++) {
          vec3 plane = edge < 3 ? edgePlane(q[edge], q[(edge + 1) % 3]) : difference;
          float minimum = 1e30, maximum = -1e30;
          for (int vertex = 0; vertex < count; vertex++) {
            float value = dot(plane, vec3(polygon[vertex], 1.0));
            minimum = min(minimum, value); maximum = max(maximum, value);
          }
          if (maximum <= 0.0) disjoint = true;
          if (minimum < 0.0) crossingPlanes |= 1 << edge;
        }
        if (disjoint) continue;
        if (crossingPlanes == 0) { partitioned = true; break; }
        // Every outside half-plane becomes a disjoint visible candidate for later occluders.
        for (int edge = 0; edge < 4 && count > 0; edge++) {
          // Every later piece is a subset of the tested polygon. A plane
          // containing it cannot cut a piece or contribute an outside area.
          if ((crossingPlanes & (1 << edge)) == 0) continue;
          vec3 plane = edge < 3 ? edgePlane(q[edge], q[(edge + 1) % 3]) : difference;
          vec2 outside[16]; int outsideCount = count;
          for (int i = 0; i < count; i++) outside[i] = polygon[i];
          clip(outside, outsideCount, -plane);
          if (area(outside, outsideCount) > 0.0) {
            if (stackSize >= 24) { failed = true; break; }
            for (int i = 0; i < outsideCount; i++) stack[stackSize * 16 + i] = outside[i];
            sizes[stackSize] = outsideCount; nextCover[stackSize] = other + 1; stackSize++;
          }
          clip(polygon, count, plane);
        }
        partitioned = true; break;
      }
      if (!partitioned) { float value = area(polygon, count); coverage += value; colorSum += value * color; }
    }
  }
  if (failed || coverage > 1.002) outputColor = vec4(1.0, 0.0, 1.0, -1.0);
  else outputColor = vec4(colorSum + (1.0 - coverage) * background, 1.0);
}
`
