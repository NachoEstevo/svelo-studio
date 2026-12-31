import {lensValues,radiusScale} from '../lib/optics.js'
import {reconstructionShader} from './reconstruct.js'
import {createPatches,patchShader} from './patch.js'

export function createOptics(gl,u) {
  const patches=createPatches(gl,u)
  function bind(settings) {
    const lens = lensValues(settings.optics)
    gl.uniform4f(u.lensWarp,lens.dx,lens.dy,lens.fit,lens.k)
    gl.uniform3f(u.lensFringe,lens.red,lens.blue,lens.guard)
    const spots=(settings.heals||[]).filter(s=>s.enabled && s.opacity>0).slice(0,16)
    gl.uniform1i(u.healCount,spots.length)
    if(!spots.length) return
    // Negative radii designate a path and let the four pin components
    // double as its bounding box without spending extra fragment uniforms.
    gl.uniform4fv(u.healPins,spots.flatMap((s,i)=>s.path?patches.bind(s,i):[s.x,s.y,s.sx,s.sy]))
    // Auto has no match control. Its optional fourth value is the measured diameter.
    gl.uniform4fv(u.healSettings,spots.flatMap(s=>[(s.path?-s.radius:s.radius)*radiusScale,s.feather/100,s.opacity/100,s.wireSignal?.[3]??s.match/100]))
  }
  return {bind,dispose:patches.dispose}
}

export const opticsShader = `
uniform vec4 lensWarp;       // horizontal, vertical, fit, radial distortion
uniform vec3 lensFringe;     // red, blue, border compensation
uniform int healCount;
uniform vec4 healPins[16];   // target and source centers in sensor space
uniform vec4 healSettings[16];

${reconstructionShader}

vec2 opticalPoint(vec2 coord,mat2 transform) {
    vec2 p = coord - .5;
    float d = lensWarp.z + 2. * dot(p,lensWarp.xy);
    vec2 v = transform * (p/d);
    return .5 + v * ((1. + lensWarp.w * 2. * dot(v,v)) / lensFringe.z);
}

vec2 sensorUV(vec2 p) {
    return (p * sourceSize - sourceRect.xy) / sourceRect.zw;
}

vec3 sensorColor(vec2 uv,vec3 raw,vec2 p,out float recovered) {
    vec3 color = detailFilter(uv,raw,recovered);
    if(showDetailMask) return color;
    vec2 redOffset = vec2(0.), blueOffset = vec2(0.);
    if (lensFringe.x != 0. || lensFringe.y != 0.) {
        vec2 v = p-.5;
        vec2 radial = v * 2. * dot(v,v);
        vec2 ur = sensorUV(p + radial*lensFringe.x);
        vec2 ub = sensorUV(p + radial*lensFringe.y);
        vec3 base = texture(photo,sensorUV(p)).rgb;
        vec2 shift = vec2(texture(photo,ur).r,texture(photo,ub).b) - base.rb;
        color.rb += shift;
        raw.rb += shift;
        redOffset = ur-uv;
        blueOffset = ub-uv;
    }
    if (sceneLinear && reconstruction>0.) color += reconstruct(uv,raw,redOffset,blueOffset);
    return color;
}

${patchShader}

vec3 opticalColor(vec2 uv,inout vec3 raw,vec2 original,out float recovered) {
    vec3 color = sensorColor(uv,raw,original,recovered);
    for(int i=0;i<16;i++) {
        if(i>=healCount) break;
        vec4 pins = healPins[i];
        vec4 settings = healSettings[i];
        float radius = abs(settings.x) * min(sourceSize.x,sourceSize.y);
        vec2 p;
        vec3 bias=vec3(0.);
        float alpha;
        if(settings.x<0.) {
            if(outsidePath(original,pins,radius))continue;
            alpha=patchSource(i,original,settings,radius,p,bias);
            if(alpha<=0.)continue;
        } else {
            vec2 delta = original - pins.xy;
            float r = length(delta*sourceSize) / max(radius,.01);
            if (r>=1.) continue;
            p = pins.zw + delta;
            alpha=(1.-smoothstep(1.-max(.001,settings.y),1.,r))*settings.z;
        }
        vec2 srcUV = sensorUV(p);
        vec4 source = texture(photo,srcUV);
        float donorDetail;
        vec3 repair = sensorColor(srcUV,source.rgb,p,donorDetail);
        alpha*=source.a;
        if (!showDetailMask && settings.x<0.) {
            repair+=bias;
            // Use donor clipping for highlight blending, keeping the
            // dedicated sensor warning tied to the unretouched exposure.
            if(sceneLinear && !rawWarning) raw=mix(raw,source.rgb+bias,alpha);
        } else if (!showDetailMask && settings.w>0.) {
            float difference=0.;
            float total=0.;
            for(int j=0;j<8;j++) {
                float angle=float(j)*.78539816;
                vec2 offset=vec2(cos(angle),sin(angle))*(1.12*radius)/sourceSize;
                vec4 dest=texture(photo,sensorUV(pins.xy + offset));
                vec4 donor=texture(photo,sensorUV(pins.zw + offset));
                float weight=dest.a*donor.a;
                difference += luminance(dest.rgb-donor.rgb)*weight;
                total += weight;
            }
            repair += settings.w*difference/max(total,.001);
        }
        color=mix(color,repair,alpha);
        recovered=mix(recovered,donorDetail,alpha);
    }
    return sceneLinear?color:clamp(color,0.,1.);
}
`
