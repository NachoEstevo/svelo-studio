import {skyShader} from './sky.js'
import {cubeShader} from './cube.js'
import {rawDetailShader} from './raw-detail.js'
import {sceneUniforms,sceneShader} from './scene.js'
import {opticsShader} from './optics.js'
import {rangeShader} from './brush.js'
import {proofShader} from './proof.js'
import {pointShader} from './points.js'
export const vertex = `#version 300 es
void main() {
    // A single full-screen triangle avoids a diagonal raster seam.
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`

export const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D photo;
uniform highp sampler3D colors;
uniform vec3 gridBreaks;
uniform vec4 gridScale;
uniform vec4 sourceRect, tile, crop;
uniform vec2 sourceSize, outputSize;
uniform mat2 inverseTransform;
uniform bool readback, preciseGrade;
uniform int clipping;
uniform vec2 sharpening;     // radius in image pixels, edge masking
uniform float split, aspect, clarityRadius;
uniform vec4 detail;          // denoise, sharpen, texture, clarity
uniform vec2 grainShape;
uniform vec3 effects;         // dehaze, vignette, grain
uniform int maskCount, overlay;
uniform vec4 positions[6];    // x, y, dx, dy
uniform vec4 shape[6];        // linear, feather, invert, enabled
uniform vec4 corrections[6];  // exposure, contrast, saturation, temperature
uniform float shadows[6];
out vec4 pixel;
${sceneUniforms}

${proofShader}
float luminance(vec3 color) {
    return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

// The Blood renderer places extra samples near black and at exposure
// clipping. Integrate its four slopes to get the 3D texture coordinates.
vec3 gridIndex(vec3 c) {
    if (gridBreaks.x == 0.0) return c * 32.0;
    vec3 index = min(c, gridBreaks.x) * gridScale.x;
    index += clamp(c - gridBreaks.x, 0.0, gridBreaks.y - gridBreaks.x) * gridScale.y;
    index += clamp(c - gridBreaks.y, 0.0, gridBreaks.z - gridBreaks.y) * gridScale.z;
    return index + max(c - gridBreaks.z, 0.0) * gridScale.w;
}

// Hardware LUT interpolation can quantize the fractional coordinates. Keep
// all eight weights in highp for high-bit-depth edited output.
vec3 trilinear(highp sampler3D grid,vec3 idx,float last) {
    ivec3 lo=ivec3(min(idx,vec3(last-1.)));
    vec3 w=idx-vec3(lo);
    vec3 c00=mix(texelFetch(grid,lo,0).rgb,texelFetch(grid,lo+ivec3(1,0,0),0).rgb,w.x);
    vec3 c10=mix(texelFetch(grid,lo+ivec3(0,1,0),0).rgb,texelFetch(grid,lo+ivec3(1,1,0),0).rgb,w.x);
    vec3 c01=mix(texelFetch(grid,lo+ivec3(0,0,1),0).rgb,texelFetch(grid,lo+ivec3(1,0,1),0).rgb,w.x);
    vec3 c11=mix(texelFetch(grid,lo+ivec3(0,1,1),0).rgb,texelFetch(grid,lo+ivec3(1,1,1),0).rgb,w.x);
    return mix(mix(c00,c10,w.y),mix(c01,c11,w.y),w.z);
}

vec3 graded(vec3 c) {
    vec3 idx=clamp(gridIndex(c),0.,32.);
    if(!preciseGrade)return texture(colors,(idx+.5)/33.).rgb;
    return trilinear(colors,idx,32.);
}

${rawDetailShader}

// Sample ungraded pixels so strong tonal adjustments don't create false edges.
vec3 detailFilter(vec2 uv, vec3 color, out float recovered) {
    recovered=0.;
    vec2 stepUV = 1.0 / sourceRect.zw;
    if (adaptiveDetail) color=adaptiveFilter(uv,stepUV,color,recovered);
    else if (detail.x > 0.0 || detail.y > 0.0) {
        vec3 filtered = color;
        float total = 1.0;
        float sigma = 0.025 + 0.18 * detail.x;
        float originalLuma = luminance(color);
        float blurred = originalLuma * 4.0;
        float contrast = 0.0;
        for (int n = 0; n < 9; ++n) {
            if (n == 4) continue;
            vec2 offset = vec2(n % 3 - 1, n / 3 - 1) * stepUV;
            vec4 neighbor;
            if (detail.x > 0.0) {
                neighbor = texture(photo, uv + offset);
                vec3 diff = color - neighbor.rgb;
                float weight = neighbor.a * exp2(-dot(diff, diff) / (sigma * sigma));
                filtered += neighbor.rgb * weight;
                total += weight;
            }
            if (detail.y > 0.0) {
                if (detail.x <= 0.0 || sharpening.x != 1.0) {
                    neighbor = texture(photo, uv + offset * sharpening.x);
                }
                float light = mix(originalLuma, luminance(neighbor.rgb), neighbor.a);
                blurred += light * (n % 2 == 1 ? 2.0 : 1.0);
                contrast = max(contrast, abs(light - originalLuma));
            }
        }
        color = mix(color, filtered / total, detail.x);
        if (detail.y > 0.0) {
            float band = luminance(color) - blurred / 16.0;
            float edge = smoothstep(0.08 * sharpening.y, 0.22 * sharpening.y + 0.0001, contrast);
            color += edge * detail.y * clamp(band * 2.3, -0.14, 0.14);
        }
    }
    if (showDetailMask) return color;
    for (int band = 0; band < 2; ++band) {
        float amount = band == 0 ? detail.z : detail.w;
        if (amount == 0.0) continue;
        float radius = band == 0 ? 2.5 : clarityRadius;
        float center = luminance(color);
        float delta = 0.0;
        for (int n = 0; n < 16; ++n) {
            float angle = float(n) * 2.399963;
            vec2 offset = vec2(cos(angle), sin(angle)) * sqrt((float(n) + 0.5) / 16.0);
            vec4 sampleColor = texture(photo, uv + offset * stepUV * radius);
            float diff = (center - luminance(sampleColor.rgb)) * sampleColor.a;
            delta += diff / (1.0 + 8.0 * diff * diff);
        }
        float midtones = 4.0 * center * (1.0 - center);
        color += delta / 16.0 * amount * (band == 0 ? 0.95 : 1.35 * midtones);
    }
    return sceneLinear?color:clamp(color, 0.0, 1.0);
}

${opticsShader}
${rangeShader}
float opacity(int i, vec2 coord, vec3 source) {
    vec2 offset = coord - positions[i].xy;
    vec2 extent = positions[i].zw;
    float feather = max(shape[i].y, 0.001);
    float weight;
    if (shape[i].x > 1.5) {
        weight=texture(paint,vec3(coord,float(i))).a;
    } else if (shape[i].x > 0.5) {
        offset.x *= aspect;
        extent.x *= aspect;
        float distance = dot(offset, extent) / max(dot(extent, extent), 1e-10);
        weight = smoothstep(-feather, feather, distance);
    } else {
        float radius = length(offset / max(abs(extent), vec2(1e-5)));
        weight = 1.0 - smoothstep(1.0 - feather, 1.0, radius);
    }
    return (shape[i].z > 0.5 ? 1.0 - weight : weight)*restrictRange(i,source);
}

${pointShader}
${sceneShader}
${cubeShader}
${skyShader}

vec3 outputColor(vec3 c) {
    bool inP3=wide;
    if(proofMode!=0) {
        if(inP3!=proofWide)c=proofWide?p3Output(c):srgbOutput(c);
        bool warning;
        c=proofColor(c,warning);
        inP3=proofWide&&!warning;
    }
    if(toP3==inP3)return c;
    return toP3?p3Output(c):srgbOutput(c);
}

vec3 localGrade(vec3 color, vec4 adjust, float shadow, float weight) {
    float dark = 1.0 - smoothstep(0.04, 0.62, luminance(color));
    color *= exp2((adjust.x + shadow * 1.7 * dark) * weight / 2.2);
    color += adjust.w * weight * vec3(0.12, 0.014, -0.12);
    color += (color - 0.5) * adjust.y * weight;
    color = mix(vec3(luminance(color)), color, 1.0 + adjust.z * weight);
    return clamp(color, 0.0, 1.0);
}

float noise(uvec2 p) {
    uint v = p.x * 1664525u + p.y * 1013904223u;
    v = (v ^ (v >> 16)) * 2246822519u;
    v = (v ^ (v >> 13)) * 3266489917u;
    return float(v ^ (v >> 16)) / 4294967296.0 - 0.5;
}

void main() {
    vec2 point = tile.xy + vec2(gl_FragCoord.x, readback ? gl_FragCoord.y : tile.w - gl_FragCoord.y);
    vec2 frame = point / outputSize;
    vec2 coord = crop.xy + frame * crop.zw;
    vec2 original = opticalPoint(coord);
    vec2 uv = (original * sourceSize - sourceRect.xy) / sourceRect.zw;
    vec4 raw = texture(photo, uv);
    vec3 reference=raw.rgb;
    if(sceneLinear&&(frame.x<split||maskCount>0))
        reference=encodeRGB(renderTone(blendHighlights(originalCamera(raw.rgb),raw.rgb,rawAdjust.w),defaultTone));
    if (frame.x < split || raw.a == 0.0) {
        if(sourceP3&&!toP3)reference=srgbOutput(reference);
        if(!sourceP3&&toP3)reference=p3Output(reference);
        pixel = deliver(reference,raw.a);
        return;
    }

    float maskAlpha = 0.0;
    float recovered;
    vec3 color = opticalColor(uv,raw.rgb,original,recovered);
    if(showDetailMask){ pixel=deliver(color,raw.a); return; }
    if(sceneLinear)color=sceneColor(color,raw.rgb,coord,reference,maskAlpha);
    else color=rasterGrade(color);
    color=applyCube(color);
    if(skyMask>=0)color=replaceSky(color,coord,reference);
    if (baseOnly) { pixel=deliver(outputColor(color),raw.a); return; }
    if (pointCount>0) {
        float matte;
        color=pointColor(color,coord,reference,recovered,matte);
        if(rangeView>=0) {
            pixel=deliver(outputColor(mix(vec3(luminance(color)*.25),color,matte)),raw.a);
            return;
        }
    }
    if (mono.r+mono.g+mono.b>0.) color=vec3(dot(monoAsSRGB?srgbOutput(color):color,mono));
    if (effects.x != 0.0) {
        float density = 0.28 * effects.x;
        float darkness = 1.0 - min(color.r, min(color.g, color.b));
        color += (color - 0.78) * density * (1.0 - 0.6 * darkness);
        color += (color - luminance(color)) * density;
        color = clamp(color, 0.0, 1.0);
    }
    if(!sceneLinear)for (int i = 0; i < 6; ++i) {
        if (i >= maskCount) break;
        float weight = opacity(i, coord, raw.rgb);
        if (i == overlay) maskAlpha = weight;
        if (shape[i].w > 0.5 && weight > 0.0) {
            color = localGrade(color, corrections[i], shadows[i], weight);
        }
    }
    vec2 dist = (frame - 0.5) * 2.0;
    float edge = smoothstep(0.04, 1.95, dot(dist, dist));
    color = mix(color, vec3(step(0.0, effects.y)), edge * abs(effects.y) * 0.94);
    if (effects.z > 0.0) {
        uvec2 cell=uvec2(point/grainShape.x);
        float grain=noise(cell)+noise(cell+301u);
        float textureNoise=noise(uvec2(point*1.89)+179u);
        grain*=1.+(grainShape.y-.5)*(1.25*textureNoise+.65);
        color += grain * effects.z * 0.17;
    }
    color=outputColor(color);
    if(sceneLinear&&rawWarning) {
        if(peak(raw.rgb/sensorLimit)>=.999) color=vec3(1.,.06,.22);
        else if(peak(developCamera(raw.rgb))>1.) color=mix(color,vec3(1.,.57,.02),.8);
    }
    if (clipping != 0) {
        float peak = max(max(color.r, color.g), color.b);
        if ((clipping & 2) != 0 && peak >= 0.998) color = vec3(1.0, 0.08, 0.04);
        else if ((clipping & 1) != 0 && peak <= 0.002) color = vec3(0.0, 0.28, 1.0);
    }
    color = mix(color, vec3(1.0, 0.0, 0.24), maskAlpha * 0.48);
    pixel = deliver(color, raw.a);
}
`
