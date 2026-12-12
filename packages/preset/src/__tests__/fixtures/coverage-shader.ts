/** Test-only analytic area of visible convex faces; no history or geometry dilation. */
export const coverageVertex = `
  uniform mat4 sourceMatrices[2];
  flat out vec4 projectedCorners[16];
  void main() {
    for (int solid = 0; solid < 2; solid++) {
      for (int i = 0; i < 8; i++) {
        vec3 corner = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1)) - 0.5;
        projectedCorners[solid * 8 + i] = sourceMatrices[solid] * vec4(corner, 1.0);
      }
    }
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

export const coverageFragment = `
  precision highp float;
  flat in vec4 projectedCorners[16];
  uniform vec2 viewportSize;
  uniform vec2 enabled;
  uniform vec2 sourceInk;
  out vec4 outputColor;
  const ivec4 faces[6] = ivec4[6](
    ivec4(1,3,7,5), ivec4(0,4,6,2), ivec4(2,6,7,3),
    ivec4(0,1,5,4), ivec4(4,5,7,6), ivec4(0,2,3,1)
  );
  // Clip in pixel-local coordinates, avoiding large-coordinate shoelace cancellation.
  void clip(inout vec2 polygon[24], inout int count, vec3 plane) {
    vec2 result[24];
    int length = 0;
    for (int i = 0; i < count; i++) {
      vec2 a = polygon[i];
      vec2 b = polygon[(i + 1) % count];
      float da = dot(plane, vec3(a, 1.0));
      float db = dot(plane, vec3(b, 1.0));
      if (da >= 0.0) result[length++] = a;
      if ((da >= 0.0) != (db >= 0.0)) result[length++] = mix(a, b, da / (da - db));
    }
    count = length;
    for (int i = 0; i < length; i++) polygon[i] = result[i];
  }
  float area(vec2 polygon[24], int count) {
    float result = 0.0;
    for (int i = 0; i < count; i++) {
      vec2 a = polygon[i], b = polygon[(i + 1) % count];
      result += a.x * b.y - a.y * b.x;
    }
    return abs(result) * 0.5;
  }
  bool face(int id, out vec3 points[4], out vec3 depth) {
    int solid = id / 6;
    if (enabled[solid] < 0.5) return false;
    vec2 minimum = vec2(1e30), maximum = vec2(-1e30);
    for (int i = 0; i < 4; i++) {
      vec4 p = projectedCorners[solid * 8 + faces[id % 6][i]];
      if (p.w <= 0.0) return false; // Host admission rejects this unsupported input.
      points[i] = vec3((p.xy / p.w + 1.0) * viewportSize * 0.5 - floor(gl_FragCoord.xy), p.z / p.w);
      minimum = min(minimum, points[i].xy);
      maximum = max(maximum, points[i].xy);
    }
    if (any(lessThan(maximum, vec2(0.0))) || any(greaterThan(minimum, vec2(1.0)))) return false;
    vec3 n = cross(points[1] - points[0], points[2] - points[0]);
    if (n.z <= 0.0) return false;
    depth.xy = -n.xy / n.z;
    depth.z = points[0].z - dot(depth.xy, points[0].xy);
    return true;
  }
  void clipFace(inout vec2 polygon[24], inout int count, vec3 points[4], vec3 depth) {
    for (int edge = 0; edge < 4 && count > 0; edge++) {
      vec2 p = points[edge].xy, d = points[(edge + 1) % 4].xy - p;
      clip(polygon, count, vec3(-d.y, d.x, d.y * p.x - d.x * p.y));
    }
    clip(polygon, count, depth + vec3(0.0, 0.0, 1.0));
    clip(polygon, count, -depth + vec3(0.0, 0.0, 1.0));
  }
  void main() {
    float ink = 0.0;
    for (int id = 0; id < 12; id++) {
      if (sourceInk[id / 6] == 0.0) continue;
      vec3 points[4], depth;
      if (!face(id, points, depth)) continue;
      vec2 polygon[24];
      polygon[0] = vec2(0.0, 0.0); polygon[1] = vec2(1.0, 0.0);
      polygon[2] = vec2(1.0, 1.0); polygon[3] = vec2(0.0, 1.0);
      int count = 4;
      clipFace(polygon, count, points, depth);
      if (count < 3) continue;
      float visible = area(polygon, count);
      for (int other = 0; other < 12; other++) {
        if (other / 6 == id / 6) continue;
        vec3 cover[4], coverDepth;
        if (!face(other, cover, coverDepth)) continue;
        vec2 intersection[24];
        int length = count;
        for (int i = 0; i < count; i++) intersection[i] = polygon[i];
        clipFace(intersection, length, cover, coverDepth);
        clip(intersection, length, depth - coverDepth);
        visible -= area(intersection, length);
      }
      ink += visible * sourceInk[id / 6];
    }
    outputColor = vec4(vec3(clamp(ink, 0.0, 1.0)), 1.0);
  }
`
