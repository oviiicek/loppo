import { BONES } from '../entities/people.ts';
import { L } from './textures.ts';

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** one program per variant: STATIC / VEHICLE / PERSON; OPEN is for the parts of the town that may hide the player */
export const worldVS = (defs: string[]) => HEAD + defs.map((d) => `#define ${d}\n`).join('') + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aColor;
layout(location=4) in vec4 aInfo;
#ifndef STATIC
layout(location=5) in vec4 iPos;
layout(location=6) in vec4 iA;
layout(location=7) in vec4 iB;
layout(location=8) in vec4 iC;
#endif
uniform mat4 uViewProj;
uniform float uTime;
#ifdef PERSON
uniform highp sampler2D uCrowd;
#endif
out vec3 vPos;
out vec3 vNorm;
out vec2 vUv;
out vec3 vCol;
flat out int vLayer;
flat out int vMat;
out vec4 vState;

void main() {
  vec3 p = aPos;
  vec3 n = aNormal.xyz;
  vec3 col = aColor.rgb;
  int mat = int(aInfo.y + 0.5);
  vState = vec4(0.0);
#ifdef STATIC
  vState.xy = aInfo.zw / 255.0;
  if (mat == 5) {
    float k = aInfo.w / 255.0;
    p.x += sin(uTime*1.3 + aPos.x*0.45 + aPos.z*0.31) * 0.22 * k;
    p.z += cos(uTime*1.1 + aPos.x*0.21 + aPos.z*0.52) * 0.16 * k;
  }
#endif
#ifdef VEHICLE
  // iPos: x,y,z,angle | iA: paint rgb, damage | iB: lights, brake, beacon, roll | iC.xy: how far the left and the right door are turned out
  // a part of a door (see doors.ts) has in aUv the place where it hangs
  int door = int(aInfo.z + 0.5);
  if (door > 0) {
    float t = door == 1 ? iC.x : -iC.y, ct = cos(t), st = sin(t);
    vec2 q = p.xz - aUv;
    p.xz = aUv + vec2(q.x*ct - q.y*st, q.x*st + q.y*ct);
    n.xz = vec2(n.x*ct - n.z*st, n.x*st + n.z*ct);
  }
  // a negative "lights" marks something held in a hand: iB.y is how far it is tipped
  if (iB.x < -0.5) {
    float cp = cos(iB.y), sp = sin(iB.y);
    p.xy = vec2(p.x*cp - p.y*sp, p.x*sp + p.y*cp);
    n.xy = vec2(n.x*cp - n.y*sp, n.x*sp + n.y*cp);
  }
  p.z += p.y * iB.w;
  float c = cos(iPos.w), s = sin(iPos.w);
  p = vec3(iPos.x + c*p.x - s*p.z, iPos.y + p.y, iPos.z + s*p.x + c*p.z);
  n = vec3(c*n.x - s*n.z, n.y, s*n.x + c*n.z);
  if (mat == 12) col *= iA.rgb;
  col *= 1.0 - iA.a * 0.72;
  vState = iB;
#endif
#ifdef PERSON
  // iPos: x, y, z, row in uCrowd | iA.xy: what he has on, sixteen pieces in each
  // aUv: the piece this corner belongs to and which of his colours it takes | aInfo.zw: the bones it hangs on | aNormal.w: how much of the second
  int row = int(iPos.w + 0.5), piece = int(aUv.x + 0.5), slot = int(aUv.y + 0.5);
  int on = int((piece < 16 ? iA.x : iA.y) + 0.5);
  if (piece > 0 && ((on >> (piece & 15)) & 1) == 0) {
    // (not his: out of the picture with it)
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  int b = int(aInfo.z + 0.5) * 3;
  vec4 m0 = texelFetch(uCrowd, ivec2(b, row), 0), m1 = texelFetch(uCrowd, ivec2(b + 1, row), 0), m2 = texelFetch(uCrowd, ivec2(b + 2, row), 0);
  if (aNormal.w > 0.0) {
    b = int(aInfo.w + 0.5) * 3;
    m0 = mix(m0, texelFetch(uCrowd, ivec2(b, row), 0), aNormal.w);
    m1 = mix(m1, texelFetch(uCrowd, ivec2(b + 1, row), 0), aNormal.w);
    m2 = mix(m2, texelFetch(uCrowd, ivec2(b + 2, row), 0), aNormal.w);
  }
  p = vec3(dot(m0, vec4(aPos, 1.0)), dot(m1, vec4(aPos, 1.0)), dot(m2, vec4(aPos, 1.0)));
  n = vec3(dot(m0.xyz, n), dot(m1.xyz, n), dot(m2.xyz, n));
  if (slot > 0) col *= texelFetch(uCrowd, ivec2(${BONES} * 3 + slot - 1, row), 0).rgb;
#endif
  vPos = p;
  vNorm = n;
  vUv = aUv;
  vCol = col;
  vLayer = int(aInfo.x + 0.5);
  vMat = mat;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

export const depthFS = HEAD + `
out vec4 o;
void main() { o = vec4(1.0); }
`;

const LIGHTING = `
uniform sampler2D uLight;
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMat;
uniform float uShadowTexel;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uFogCol, uCamPos, uTarget;
uniform vec4 uLightArea;
uniform vec2 uFog;
uniform float uNight, uWet, uTime;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.317, 289.173))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
// rgb: the light of lamps. a: how much of the sky the ground sees, less at the foot of whatever stands on it
vec4 lightAt(vec2 xz) { return texture(uLight, (xz - uLightArea.xy) * uLightArea.zw); }
vec3 lampLight(vec2 xz) { return lightAt(xz).rgb; }
float shadowAt(vec3 p) {
  vec4 sp = uShadowMat * vec4(p, 1.0);
  vec3 q = sp.xyz * 0.5 + 0.5;
  if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0 || q.z >= 1.0) return 1.0;
  float t = uShadowTexel;
  // (three reads, each of them soft by itself: a fourth cannot be seen, and every pixel would pay for it)
  float s = texture(uShadow, vec3(q.xy + vec2(0.1*t, -1.0*t), q.z))
          + texture(uShadow, vec3(q.xy + vec2(0.82*t, 0.6*t), q.z))
          + texture(uShadow, vec3(q.xy + vec2(-0.92*t, 0.4*t), q.z));
  return s / 3.0;
}
`;

export const worldFS = (defs: string[]) => HEAD + `precision highp sampler2DArray;
` + defs.map((d) => `#define ${d}\n`).join('') + `
in vec3 vPos;
in vec3 vNorm;
in vec2 vUv;
in vec3 vCol;
flat in int vLayer;
flat in int vMat;
in vec4 vState;
uniform sampler2DArray uTex;
uniform sampler2D uSigns;
uniform vec2 uPlayerScr;
uniform vec3 uPlayerPos;
uniform float uCutR, uPlayerDist;
out vec4 outColor;
` + LIGHTING + `
void main() {
#ifdef STATIC
  // (asked for first, before anything may be dropped)
  vec2 du = dFdx(vUv), dv = dFdy(vUv);
#endif
#ifdef OPEN
  // see through roofs and walls that hide the player. The line of sight runs from the camera's side of the
  // player, so whatever stands on the far side can never be in the way
  if (vMat != 15 && vPos.y > 2.4 && (vPos.z - uPlayerPos.z) * sign(uCamPos.z - uPlayerPos.z) > -0.2) {
    float d = distance(gl_FragCoord.xy, uPlayerScr);
    if (d < uCutR && distance(vPos, uCamPos) < uPlayerDist - 1.5) {
      int x = int(gl_FragCoord.x) & 3, y = int(gl_FragCoord.y) & 3;
      const float dm[16] = float[16](0.03,0.53,0.16,0.66, 0.78,0.28,0.91,0.41, 0.22,0.72,0.09,0.59, 0.97,0.47,0.84,0.34);
      float keep = 0.16 + 0.84 * smoothstep(uCutR*0.62, uCutR, d);
      if (dm[y*4 + x] > keep) discard;
    }
  }
#endif
  vec3 N = normalize(vNorm);
  vec4 tex;
  bool ground = false;
#ifdef STATIC
  float lod = 0.0, dice = 0.5;
  ground = vMat == 6 || vMat == 16;
  // road, pavement and concrete are laid in squares: each is turned another way, and now and then it is another picture
  bool squares = ground && (vLayer == ${L.ASPHALT} || vLayer == ${L.SIDEWALK} || vLayer == ${L.CONCRETE});
  if (squares || (vMat == 14 && vLayer == ${L.GRASS})) {
    // which of its smaller copies a picture needs here. Worked out by hand, for where a square ends and the next one is
    // turned another way the graphics chip would take the smallest, and the edges would shine
    lod = 8.0 + 0.25*log2(dot(du, du)*dot(dv, dv) + 1e-16);
  }
  if (squares) {
    vec2 c = floor(vUv), q = vUv - c;
    float turn = hash(c), pic = float(vLayer);
    if (turn > 0.5) q.x = 1.0 - q.x;
    if (fract(turn*2.0) > 0.5) q.y = 1.0 - q.y;
    if (fract(turn*4.0) > 0.5) q = q.yx;
    dice = fract(turn*8.0);
    if (vLayer == ${L.ASPHALT} && dice < 0.25) pic = dice < 0.14 ? ${L.MENDED}.0 : ${L.MANHOLE}.0;
    else if (vLayer == ${L.SIDEWALK} && dice < 0.12) pic = ${L.SLABS}.0;
    tex = textureLod(uTex, vec3(q, pic), lod);
  } else
#endif
  if (vMat == 2) tex = texture(uSigns, vUv);
  else tex = texture(uTex, vec3(vUv, float(vLayer)));
  vec3 base = tex.rgb * vCol;
  float NdL = max(dot(N, uSunDir), 0.0);
  float sh = NdL > 0.0 || vMat == 5 ? shadowAt(vPos + N*(vMat == 5 ? 0.3 : 0.14)) : 0.0;
  vec3 amb = mix(uGroundCol, uSkyCol, N.y*0.5 + 0.5);
  vec4 lamps = lightAt(vPos.xz + N.xz*1.2);
#ifdef PERSON
  // (people are round: there is no edge where their sides end and their tops begin)
  float ao = mix(mix(0.62, 1.0, smoothstep(0.0, 3.2, vPos.y)), mix(lamps.a, 1.0, smoothstep(0.16, 0.5, vPos.y)), smoothstep(0.1, 0.8, N.y));
#else
  float ao = N.y > 0.5 ? (vMat == 4 ? 1.0 : mix(lamps.a, 1.0, smoothstep(0.16, 0.5, vPos.y))) : mix(0.62, 1.0, smoothstep(0.0, 3.2, vPos.y));
#endif
  vec3 lm = lamps.rgb * (1.0 - smoothstep(3.0, 11.0, vPos.y));
  // (next to a lamp the eye no longer sees how blue the night is, and its light stays warm)
  vec3 light = (amb*ao + uSunCol*(NdL*sh))*(1.0 - uNight*min(0.6, lm.r*1.1)) + lm*(0.6 + 0.4*clamp(N.y + 0.4, 0.0, 1.0));
  vec3 color = base * light;
  // what shines needs to know where it is seen from. Dry ground, lawns and roofs are most of the picture and go without
  vec3 V = vec3(0.0), R = V, sky = V;
  float glint = 0.0;
  if (vMat == 1 || vMat == 4 || vMat == 11 || vMat == 12 || (ground && uWet > 0.01)) {
    V = normalize(uCamPos - vPos);
    R = reflect(-V, N);
    sky = mix(uGroundCol*1.3, uSkyCol*1.7, clamp(R.y*0.8 + 0.3, 0.0, 1.0));
    glint = pow(max(dot(R, uSunDir), 0.0), 40.0) * sh;
  }

  if (vMat == 1) {
    float glass = tex.a;
    if (glass > 0.01) {
      vec2 cell = floor(vUv);
      float h = hash(cell + vec2(float(vLayer)*7.13, 3.7));
      float lit = step(h, uNight*0.42);
      vec3 warm = mix(vec3(1.0, 0.68, 0.32), vec3(0.72, 0.84, 1.0), step(0.86, hash(cell*1.73 + 0.5)));
      color = mix(color, color*0.6 + sky*0.42 + uSunCol*glint*1.4, glass*(1.0 - lit));
      color = mix(color, warm*(0.95 + 1.1*hash(cell*3.1 + 1.3)), glass*lit*smoothstep(0.05, 0.6, uNight));
    }
  } else if (vMat == 2) {
    color += base * uNight * 1.05;
  } else if (vMat == 3) {
    color = base * (0.9 + uNight*3.2);
  } else if (vMat == 4) {
    vec2 w = vPos.xz * 0.5;
    vec3 Nw = normalize(vec3(
      (cos(w.x*2.1 + uTime*1.3) + cos((w.x + w.y)*3.1 + uTime*1.9))*0.05 + (noise(w*3.0 + uTime*0.6) - 0.5)*0.12,
      1.0,
      (cos(w.y*1.7 - uTime*1.1) + cos((w.x - w.y)*2.6 - uTime*1.6))*0.05 + (noise(w*3.0 - uTime*0.5 + 9.0) - 0.5)*0.12));
    vec3 Rw = reflect(-V, Nw);
    float fres = 0.25 + 0.6*pow(1.0 - max(dot(V, Nw), 0.0), 3.0);
    color = mix(color, mix(uGroundCol, uSkyCol*1.8, clamp(Rw.y, 0.0, 1.0)), fres);
    color += uSunCol * pow(max(dot(Rw, uSunDir), 0.0), 140.0) * 4.0 * sh;
    color += lampLight(vPos.xz + normalize(vPos.xz - uCamPos.xz)*3.0 + Nw.xz*9.0) * 0.9;
#ifdef STATIC
  } else if (vMat == 5) {
    // (only the town has anything that grows, the programs of cars and people go without it)
    // leaves: the sun goes some way round a crown and through it, and no leaf throws a really black shadow on another
    float w = clamp(dot(N, uSunDir)*0.64 + 0.36, 0.0, 1.0);
    w *= w * (0.3 + 0.7*sh);
    color = base * (amb*ao + uSunCol*w*(1.1 + uNight) + lm*(0.6 + 0.4*clamp(N.y + 0.4, 0.0, 1.0)));
    color += base * uSunCol * vec3(0.5, 0.42, 0.05) * (w*w);
  } else if (ground) {
    // slow clouds keep a large place alive: lighter here, darker there, this way warmer and that way colder
    vec4 n = clamp((textureLod(uTex, vec3(vPos.xz*0.0117, ${L.CLOUDS}.0), 0.0) - 0.5)*2.6 + 0.5, 0.0, 1.0);
    float hue = (n.g - 0.6) * (vLayer == ${L.COBBLE} ? 0.09 : 0.05);
    vec3 tone = (0.9 + 0.12*n.r + 0.08*n.a) * vec3(1.0 + hue, 1.0, 1.0 - hue);
    if (vLayer == ${L.CONCRETE}) tone *= 0.93 + 0.14*dice;
    base *= tone;
    if (vMat == 16) {
      // a line on the road is chipped, most of all along its edges and where everybody drives
      // (the chips are not turned with the squares of road, or a stripe would be cut where two of them meet)
      vec2 e = 1.0 - abs(vState.xy*2.0 - 1.0);
      float chip = textureLod(uTex, vec3(vUv, ${L.ASPHALT}.0), lod).a;
      float left = clamp((chip*0.8 + min(2.4*min(e.x, e.y), 0.6) - 0.3 - 0.36*n.a)*2.6, 0.0, 1.0);
      base = mix(tex.rgb*tone, vCol*(0.8 + 0.1*chip), left*0.92);
    }
    color = base * light;
    if (uWet > 0.01 && N.y > 0.9) {
      // puddles have an edge, and the more it has rained the further they spread
      float deep = n.a*0.8 + n.b*0.3 + 0.1*uWet, pud = smoothstep(0.95, 0.99, deep), rim = smoothstep(0.86, 0.95, deep) - pud;
      float w = uWet * (0.75 + 0.25*pud);
      // drops make rings in them, now here and now there
      vec2 cell = vPos.xz*1.15, c = floor(cell);
      float beat = uTime*1.3 + 7.0*hash(c), life = fract(beat), die = hash(c + floor(beat)*0.37);
      float ring = smoothstep(0.06, 0.0, abs(distance(cell - c, vec2(0.3 + 0.4*die, 0.3 + 0.4*fract(die*16.0))) - 0.28*life)) * (1.0 - life) * step(0.45, fract(die*4.0)) * pud;
      color *= 1.0 - (0.3 + 0.25*pud + 0.14*rim)*w;
      vec2 dir = normalize(vPos.xz - uCamPos.xz);
      vec3 streak = vec3(0.0);
      float j = (n.a - 0.5) * 0.7;
      for (int i = 1; i <= 4; i++) {
        float fi = float(i);
        streak += lampLight(vPos.xz + dir*(fi*1.3) + vec2(j, -j)) * (1.1 - fi/5.2);
      }
      color += streak * (0.1 + 0.16*pud + 0.15*ring) * w;
      // the sky with its clouds lies in the puddles, and there is a little of it on the rest, more where one looks at it flat
      float cloud = pud > 0.0 ? textureLod(uTex, vec3((vPos.xz + R.xz*24.0)*0.021 + uTime*0.004, ${L.CLOUDS}.0), 0.0).r : 0.5;
      color += uSkyCol * w * (0.03 + 0.35*(1.0 - V.y) + pud*clamp(1.3*cloud - 0.36, 0.06, 0.6) + 0.3*ring);
      color += uSunCol * pow(max(dot(R, uSunDir), 0.0), 60.0) * w * pud * sh;
    }
#endif
  } else if (vMat == 7) {
    color = base * (0.85 + vState.x*4.0);
  } else if (vMat == 8) {
    color = base * (0.55 + vState.x*0.9 + vState.y*3.0);
  } else if (vMat == 9 || vMat == 10) {
    float f = step(0.5, fract(uTime*2.4 + (vMat == 10 ? 0.5 : 0.0)));
    color = vState.z > 0.5 ? base * (0.8 + 5.0*f) : base*(light*0.8 + 0.15);
  } else if (vMat == 11) {
    color = mix(color, sky, 0.45) + uSunCol*glint*1.5;
  } else if (vMat == 12) {
    color += sky*0.09 + uSunCol*glint*0.8 + vec3(pow(max(1.0 - V.y, 0.0), 3.0))*uSkyCol*0.3;
  } else if (vMat == 13) {
    color = base * 2.2;
#ifdef STATIC
  } else if (vMat == 14 && (vLayer == ${L.GRASS} || vLayer == ${L.RAPE} || vLayer == ${L.WHEAT})) {
    // what grows on the ground: slow clouds make it juicy here and dry there
    vec4 n = clamp((textureLod(uTex, vec3(vPos.xz*0.0117, ${L.CLOUDS}.0), 0.0) - 0.5)*2.6 + 0.5, 0.0, 1.0);
    vec3 g = tex.rgb;
    if (vLayer == ${L.GRASS}) {
      // a lawn is worn through in places, tufts and flowers grow where nobody mows
      // (every square of them is turned another way, or the same flowers would come round again and again)
      vec2 q = mat2(0.8, 0.6, -0.6, 0.8)*vPos.xz*0.096, c = floor(q);
      float h = hash(c);
      q -= c;
      if (h > 0.5) q.x = 1.0 - q.x;
      if (fract(h*8.0) > 0.5) q.y = 1.0 - q.y;
      if (fract(h*32.0) > 0.5) q = q.yx;
      vec4 t = textureLod(uTex, vec3(q, ${L.TUFTS}.0), lod - 0.2);
      // (round a path it is worn by everybody who steps off it, see ground() in city.ts)
      float worn = n.g*0.7 + n.a*0.5, bare = smoothstep(1.0, 1.12, worn + vState.y*1.05 + (g.g - 0.48)*1.1);
      vec3 soil = vec3(0.465, 0.41, 0.31)*(0.35 + 1.5*g.g);
      g = mix(g, t.rgb, t.a*smoothstep(0.35, 0.6, n.b)*(1.0 - bare));
      g *= mix(vec3(0.84, 0.96, 0.82), vec3(1.20, 1.08, 1.0), clamp(n.r + 0.6*smoothstep(0.7, 1.0, worn), 0.0, 1.3)) * (0.93 + 0.14*n.a);
      g = mix(g, soil, bare*mix(0.8 - 0.45*uNight, 1.0, vState.y));
    } else {
      // a field has the tracks of a tractor in it, and nobody here drives straight
      float wheel = abs(abs(fract((vPos.z + n.b*2.4 + n.a*0.5)/15.0) - 0.5)*15.0 - 0.95);
      g *= (0.84 + 0.2*n.r + 0.1*n.a) * (1.0 - 0.3*smoothstep(0.5, 0.1, wheel + (g.g - 0.6)*0.5));
    }
    color = g * vCol * light * (0.9 - 0.16*uWet);
  } else if (vMat == 14) {
    vec4 n = textureLod(uTex, vec3(vPos.xz*0.0117, ${L.CLOUDS}.0), 0.0);
    color *= (0.66 + 0.24*n.r + 0.24*n.a) * (1.0 - 0.18*uWet);
#endif
  }
#ifdef PERSON
  // somebody this small would melt into the ground: his outline is darker, as if it were drawn
  color *= 0.5 + 0.64*smoothstep(0.0, 0.6, dot(N, normalize(uCamPos - vPos)));
#endif
  float f = smoothstep(uFog.x, uFog.y, distance(vPos.xz, uTarget.xz));
  outColor = vec4(mix(color, uFogCol, f), 1.0);
}
`;

// ---------- light map: every lamp and headlight splatted into a top-down texture ----------
export const lightVS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA; // x, z, radius, kind
layout(location=2) in vec4 iB; // colour, intensity
layout(location=3) in vec4 iC; // dir x, dir z, cos of half angle, -
uniform vec4 uLightArea;
out vec2 vRel;
flat out vec4 vB;
flat out vec4 vC;
flat out float vKind;
void main() {
  vRel = aCorner;
  vB = iB;
  vC = iC;
  vKind = iA.w;
  vec2 world = iA.xy + aCorner * iA.z;
  // kind 2 is the foot of something: iB is half its size, how round it is and how dark, iA.z how far round it the ground is darker, iC which way it faces
  if (iA.w > 1.5) {
    vRel = aCorner * (iB.xy + iB.z + iA.z);
    vC.w = iA.z;
    world = iA.xy + vec2(iC.x*vRel.x - iC.y*vRel.y, iC.y*vRel.x + iC.x*vRel.y);
  }
  gl_Position = vec4((world - uLightArea.xy) * uLightArea.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;
export const lightFS = HEAD + `
in vec2 vRel;
flat in vec4 vB;
flat in vec4 vC;
flat in float vKind;
out vec4 o;
void main() {
  if (vKind > 1.5) {
    float s = 1.0 - clamp((length(max(abs(vRel) - vB.xy, 0.0)) - vB.z) / vC.w, 0.0, 1.0);
    o = vec4(0.0, 0.0, 0.0, 1.0 - vB.w*s*s);
    return;
  }
  float d = length(vRel);
  if (d >= 1.0) discard;
  float i = (1.0 - d) * (1.0 - d);
  if (vKind > 0.5 && vKind < 1.5) {
    float a = dot(vRel / max(d, 0.001), vC.xy);
    i = smoothstep(vC.z, mix(vC.z, 1.0, 0.7), a) * (1.0 - d) * smoothstep(0.02, 0.2, d) * 1.6;
  }
  o = vec4(vB.rgb * vB.a * i, 0.0);
}
`;

// ---------- ground decals: skid marks, paint splats, scorch marks ----------
export const decalVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aKind;
uniform mat4 uViewProj;
out vec3 vPos;
out vec2 vUv;
out vec4 vColor;
flat out vec2 vKind;
void main() {
  vPos = aPos;
  vUv = aUv;
  vColor = aColor;
  vKind = aKind;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;
export const decalFS = HEAD + `
in vec3 vPos;
in vec2 vUv;
in vec4 vColor;
flat in vec2 vKind;
out vec4 o;
` + LIGHTING + `
void main() {
  float a = vColor.a;
  if (vKind.x < 0.5) {
    a *= smoothstep(1.0, 0.55, abs(vUv.x*2.0 - 1.0));
  } else {
    vec2 q = vUv*2.0 - 1.0;
    float r = length(q);
    float ang = atan(q.y, q.x);
    float edge = 0.62 + 0.16*sin(ang*5.0 + vKind.y) + 0.12*sin(ang*9.0 + vKind.y*2.3);
    float drops = step(0.83, noise(q*6.0 + vKind.y));
    a *= max(smoothstep(edge + 0.05, edge - 0.05, r), drops * step(r, 1.0));
  }
  if (a < 0.01) discard;
  vec4 lit = lightAt(vPos.xz);
  vec3 light = uSkyCol*lit.a + uSunCol * max(uSunDir.y, 0.0) * shadowAt(vPos + vec3(0.0, 0.1, 0.0)) + lit.rgb;
  vec3 color = vColor.rgb * light;
  float f = smoothstep(uFog.x, uFog.y, distance(vPos.xz, uTarget.xz));
  o = vec4(mix(color, uFogCol, f) * a, a);
}
`;

// ---------- particles (premultiplied alpha, so glow and smoke share one draw call) ----------
export const partVS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA; // pos, size
layout(location=2) in vec4 iB; // colour rgba
layout(location=3) in vec4 iC; // kind, stretch x, stretch y, stretch z
uniform mat4 uViewProj;
uniform vec3 uRight, uUp;
out vec2 vQ;
flat out vec4 vB;
flat out float vKind;
void main() {
  vQ = aCorner;
  vB = iB;
  vKind = iC.x;
  vec3 p;
  if (iC.x > 1.5 && iC.x < 2.5) {
    p = iA.xyz + uRight * aCorner.x * 0.025 + iC.yzw * aCorner.y * iA.w;
  } else {
    p = iA.xyz + (uRight * aCorner.x + uUp * aCorner.y) * iA.w;
  }
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;
export const partFS = HEAD + `
in vec2 vQ;
flat in vec4 vB;
flat in float vKind;
uniform vec3 uAmbient;
out vec4 o;
void main() {
  float r = length(vQ);
  float a = vB.a;
  if (vKind < 0.5) {          // smoke, dust, spray: lit by the sky
    a *= smoothstep(1.0, 0.25, r);
    o = vec4(vB.rgb * uAmbient * a, a);
  } else if (vKind < 1.5) {   // glow: fire, sparks, muzzle flash
    a *= smoothstep(1.0, 0.0, r);
    o = vec4(vB.rgb * a, 0.0);
  } else if (vKind < 2.5) {   // rain streak
    a *= smoothstep(1.0, 0.0, abs(vQ.x)) * smoothstep(1.0, 0.4, abs(vQ.y));
    o = vec4(vB.rgb * uAmbient * a, a * 0.6);
  } else {                    // solid bit: confetti, debris, coins
    if (r > 0.85) discard;
    o = vec4(vB.rgb * max(uAmbient, vec3(0.6)) * a, a);
  }
}
`;

// ---------- mission markers: glowing ring and beam ----------
export const markerVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in float aFade;
uniform mat4 uViewProj;
uniform vec4 uMarker; // x, z, radius, height
uniform float uTime;
out float vFade;
out float vAng;
void main() {
  float pulse = 1.0 + 0.07*sin(uTime*4.0);
  vec3 p = vec3(uMarker.x + aPos.x*uMarker.z*pulse, 0.12 + aPos.y*uMarker.w, uMarker.y + aPos.z*uMarker.z*pulse);
  vFade = aFade;
  vAng = atan(aPos.z, aPos.x);
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;
export const markerFS = HEAD + `
in float vFade;
in float vAng;
uniform vec3 uColor;
uniform float uTime;
out vec4 o;
void main() {
  float dash = 0.65 + 0.35*step(0.0, sin(vAng*8.0 + uTime*5.0));
  o = vec4(uColor * vFade * dash, 0.0);
}
`;

// ---------- post processing ----------
export const fsVS = HEAD + `
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p*2.0 - 1.0, 0.0, 1.0);
}
`;
export const brightFS = HEAD + `
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUv + uTexel*vec2(-1,-1)).rgb;
  c += texture(uSrc, vUv + uTexel*vec2( 1,-1)).rgb;
  c += texture(uSrc, vUv + uTexel*vec2(-1, 1)).rgb;
  c += texture(uSrc, vUv + uTexel*vec2( 1, 1)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * max(0.0, l - uThreshold) / max(l, 0.001), 1.0);
}
`;
export const blurFS = HEAD + `
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uDir;
out vec4 o;
void main() {
  vec3 c = texture(uSrc, vUv).rgb * 0.227;
  c += (texture(uSrc, vUv + uDir*1.385).rgb + texture(uSrc, vUv - uDir*1.385).rgb) * 0.316;
  c += (texture(uSrc, vUv + uDir*3.231).rgb + texture(uSrc, vUv - uDir*3.231).rgb) * 0.070;
  o = vec4(c, 1.0);
}
`;
export const composeFS = HEAD + `
in vec2 vUv;
uniform sampler2D uScene, uBloomA, uBloomB;
uniform vec3 uTint;
uniform float uBloom, uSat, uContrast, uDamage, uGray;
out vec4 o;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  c += (texture(uBloomA, vUv).rgb * 0.75 + texture(uBloomB, vUv).rgb * 0.85) * uBloom;
  // soft shoulder instead of hard clipping
  vec3 hi = max(c - 0.72, 0.0);
  c = min(c, 0.72) + 0.28 * (1.0 - exp(-hi / 0.28));
  c *= uTint;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat * (1.0 - uGray));
  c = (c - 0.45) * uContrast + 0.45;
  vec2 q = vUv - 0.5;
  float v = dot(q, q);
  c *= 1.0 - v*0.55;
  c = mix(c, vec3(0.55, 0.02, 0.02), uDamage * smoothstep(0.08, 0.5, v));
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
