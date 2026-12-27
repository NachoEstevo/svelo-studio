import {maskView} from './mask-space.js'
import {maskPlan} from '../lib/mask-links.js'

export function bindMasks(gl, uniforms, items, settings={}, ratio=1) {
  const count = Math.min(items?.length || 0, 6)
  gl.uniform1i(uniforms.maskCount, count)
  if (!count) return
  const linked=items.some(m=>m.links?.length)
  gl.uniform1i(uniforms.linkedMasks,linked)
  if(linked){
    const plan=maskPlan(items)
    if(!plan)throw Error('Invalid mask combination.')
    gl.uniform3iv(uniforms.maskOrder,plan.order)
    gl.uniform2iv(uniforms.maskLinks,plan.links)
  }
  const limits=[], falloff=[]
  const warp=maskView(ratio,settings)?.matrix
  const positions = [], shape = [], corrections = [], tone = []
  for (let i = 0; i < count; ++i) {
    const m = items[i]
    const project=warp&&m.type==='brush'&&m.anchor==='photo'
    // Brush masks do not use the analytic shape's bounds. Reuse those
    // four values for the upright inverse transform on corrected photos.
    if(project)positions.push(...warp)
    else positions.push(m.x, m.y, m.dx, m.dy)
    const r=m.range
    limits.push(...(r?[r.low/100,r.high/100,r.hue*Math.PI/180,r.width*Math.PI/180]:[0,0,0,0]))
    falloff.push((r?.softness??50)/100)
    shape.push(project?3:m.type==='brush'?2:+(m.type === 'linear'), (m.feather ?? 100) / 100, +!!m.invert, +(m.enabled !== false))
    corrections.push(m.exposure || 0, (m.contrast || 0) / 100, (m.saturation || 0) / 100, (m.temperature || 0) / 100)
    tone.push((m.shadows||0)/100,(m.highlights||0)/100,(m.tint||0)/100,(m.density??100)/100)
  }
  gl.uniform4fv(uniforms.limits,limits)
  gl.uniform1fv(uniforms.falloff,falloff)
  gl.uniform4fv(uniforms.positions, positions)
  gl.uniform4fv(uniforms.shape, shape)
  gl.uniform4fv(uniforms.corrections, corrections)
  gl.uniform4fv(uniforms.localTone,tone)
}

export const maskShader=`
uniform int maskCount, overlay;
uniform vec4 positions[6];    // x, y, dx, dy
uniform vec4 shape[6];        // shape type, feather, invert, enabled
uniform vec4 corrections[6];  // exposure, contrast, saturation, temperature
uniform vec4 localTone[6];    // shadows, highlights, tint, density
uniform bool linkedMasks;
uniform ivec3 maskOrder[6];  // layer, first link, link count
uniform ivec2 maskLinks[15]; // source, operation. Six layers form at most 15 links.
float maskWeights[6];

float shapeWeight(int i,vec2 coord) {
    vec2 offset = coord - positions[i].xy;
    vec2 extent = positions[i].zw;
    float feather = max(shape[i].y, 0.001);
    float weight;
    if (shape[i].x > 1.5) {
        vec2 uv=coord;
        if(shape[i].x>2.5)uv=opticalPoint(coord,mat2(positions[i].xy,positions[i].zw));
        weight=texture(paint,vec3(uv,float(i))).r;
    } else if (shape[i].x > 0.5) {
        offset.x *= aspect;
        extent.x *= aspect;
        float distance = dot(offset, extent) / max(dot(extent, extent), 1e-10);
        weight = smoothstep(-feather, feather, distance);
    } else {
        float radius = length(offset / max(abs(extent), vec2(1e-5)));
        weight = 1.0 - smoothstep(1.0 - feather, 1.0, radius);
    }
    return weight;
}

float finishMask(int i,float weight,vec3 source) {
    return localTone[i].w*(shape[i].z > 0.5 ? 1.0 - weight : weight)*restrictRange(i,source);
}

// Apply links before inversion and color restrictions. The order of
// adjustments stays independent of the order required to evaluate shapes.
void resolveMasks(vec2 coord,vec3 source,out float weights[6]) {
    for(int k=0;k<6;k++){
        if(k>=maskCount)break;
        int i=linkedMasks?maskOrder[k].x:k;
        float w=shapeWeight(i,coord);
        if(linkedMasks){
            for(int n=0;n<5;n++){
                if(n>=maskOrder[k].z)break;
                ivec2 link=maskLinks[maskOrder[k].y+n];
                float b=weights[link.x];
                if(link.y==0)w+=b*(1.-w);
                else w*=link.y==1?1.-b:b;
            }
        }
        weights[i]=finishMask(i,w,source);
    }
}

float nearbyMask(int i,vec2 coord,vec3 source) {
    if(!linkedMasks)return finishMask(i,shapeWeight(i,coord),source);
    float nearby[6];
    resolveMasks(coord,source,nearby);
    return nearby[i];
}
`
