import {createHueSatMaps,hueSatShader} from './huesat.js'
import {createProfileLook,profileLookShader} from './profile-look.js'
import {rawDefaults} from '../lib/settings.js'

// Blood builds the camera and exposure transforms and the luminance response.
// Keep the 3-D creative LUT independent of both for interactive RAW adjustment.
const toneKeys=['contrast','highlights','shadows','whites','blacks']
export function creativeGrade({curves,hsl,grading,balance,lutId,lutAmount}) {
  const edited=lutId||hsl?.some(row=>row.some(Boolean))||grading?.some(([,s,l])=>s||l)||
    curves?.some(points=>points.some(([x,y])=>x!==y))
  return edited?{curves,hsl,grading,balance,lutId,lutAmount}:null
}

export function createScene(gl,u,engine){
  const sampler=gl.TEXTURE_2D,texture=gl.createTexture()
  gl.activeTexture(gl.TEXTURE4)
  gl.bindTexture(sampler,texture)
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(sampler,k,gl.NEAREST)
  gl.texStorage2D(sampler,1,gl.R32F,2048,2)
  gl.uniform1i(u.peakTable,4)
  gl.activeTexture(gl.TEXTURE0)
  // Raster P3 can be on screen before any scene-linear camera source.
  gl.uniformMatrix3fv(u.toSRGB,false,engine.scenePlan().output)
  const maps=createHueSatMaps(gl,u)
  const profile=createProfileLook(gl,u)
  let curveKey,source,base
  function bind(scene,s,options,hasGrade){
    gl.uniform1i(u.sceneLinear,!!scene)
    gl.uniform1i(u.toP3,!!options.toP3)
    gl.uniform1i(u.toScreen,!!options.screen)
    if(!scene)return
    const plan=engine.scenePlan(s,scene)
    if(source!==scene){
      base=engine.scenePlan({cameraProfile:scene.beforeProfile,hueSatMap:scene.beforeHueSatMap},scene)
      maps.before(base.map)
      gl.uniformMatrix3fv(u.asShot,false,base.input)
      gl.uniformMatrix3fv(u.toSRGB,false,base.output)
      gl.uniformMatrix3fv(u.fromSRGB,false,base.inverse)
      gl.uniform4fv(u.defaultTone,base.tone)
      gl.uniform3fv(u.sensorLimit,scene.clipLevels||[2,2,2])
      source=scene
    }
    maps.bind(plan.map,base.map)
    profile.bind(plan.profile)
    gl.uniformMatrix3fv(u.develop,false,plan.balanced)
    gl.uniform4fv(u.tone,plan.tone)
    gl.uniform4f(u.rawAdjust,(s.saturation||0)/100,(s.vibrance||0)/100,(s.recovery??rawDefaults.recovery)/100,rawDefaults.recovery/100)
    const canRepair=scene.clipLevels && scene.whiteBalanceSource!=='monochrome'
    gl.uniform1f(u.reconstruction,canRepair?Math.min(1,Math.max(0,s.reconstruction||0)/100):0)
    gl.uniform1i(u.recoveryLegacy,!!s.recoveryLegacy)
    gl.uniform1i(u.rawWarning,!!options.rawWarning)
    gl.uniform1i(u.look,hasGrade)
    if(!plan.tone[2])return
    const key=toneKeys.map(k=>s[k]||0).join()
    if(curveKey===key)return
    gl.activeTexture(gl.TEXTURE4)
    gl.texSubImage2D(sampler,0,0,0,2048,2,gl.RED,gl.FLOAT,engine.sceneTone(s))
    gl.activeTexture(gl.TEXTURE0)
    curveKey=key
  }
  return {bind,dispose(){maps.dispose();profile.dispose();gl.deleteTexture(texture)}}
}

export const sceneUniforms=`
uniform bool sceneLinear, toP3, toScreen, look, rawWarning;
uniform mat3 asShot, develop, toSRGB, fromSRGB;
uniform vec4 tone, defaultTone;
uniform vec4 rawAdjust;
uniform vec3 sensorLimit;
uniform float reconstruction;
uniform bool recoveryLegacy;
uniform highp sampler2D peakTable;
`

export const sceneShader=`
float peak(vec3 v) {return max(v.x,max(v.y,v.z));}
float p3Y(vec3 c) {return dot(c,vec3(.22897456,.69173852,.07928691));}

${hueSatShader}
${profileLookShader}

// The first gamut limit in the RAW path. Reduce chroma towards an equal-Y
// neutral instead of cutting individual channels. Inputs are still linear.
vec3 fitGamut(vec3 c,float y) {
    float lo=min(c.x,min(c.y,c.z)),hi=peak(c);
    if(lo>=0.&&hi<=1.)return c;
    y=clamp(y,0.,1.);
    float t=1.;
    if(lo<0.)t=min(t,y/(y-lo));
    if(hi>1.)t=min(t,(1.-y)/(hi-y));
    return clamp(mix(vec3(y),c,t),0.,1.);
}

float gainAt(int i) {
    return texelFetch(peakTable,ivec2(i & 2047,i >> 11),0).r;
}

vec3 renderTone(vec3 c,vec4 curve) {
    float x=peak(c);
    if(x<=0.)return vec3(0.);
    if(curve.z>0.) {
        float t=sqrt(x/(x+curve.w))*4095.;
        int i=min(4094,int(t));
        float gain=mix(gainAt(i),gainAt(i+1),t-float(i));
        c*=gain;
        x*=gain;
    }
    if(x>curve.x) {
        float d=x-curve.x;
        c*=(1.-curve.y*curve.y/(curve.y+d))/x;
    }
    return fitGamut(c,p3Y(c));
}

vec3 localLight(vec3 c,vec4 a,vec4 local,float w) {
    float y=max(p3Y(c),0.);
    float dark=1.-smoothstep(.003,.35,y);
    float ev=a.x+local.x*1.7*dark+a.y*clamp(log2(max(y,.0001)/.18),-4.,4.)*.35;
    if(local.y!=0.)ev+=local.y*1.35*smoothstep(.10,.86,y);
    vec3 tint=local.z*vec3(.23,-.28,.23);
    c*=exp2((vec3(ev)+a.w*vec3(.55,0.,-.65)+tint)*w);
    return mix(vec3(p3Y(c)),c,1.+a.z*w);
}

// A .cube or a curve is a display-referred transform. Evaluate its change
// in sRGB and carry the out-of-sRGB residual in the linear P3 working space.
vec3 creative(vec3 p3) {
    if(!look)return encodeRGB(p3);
    vec3 rgb=clamp(toSRGB*p3,0.,1.);
    vec3 edited=graded(encodeRGB(rgb));
    p3+=fromSRGB*(linearize(edited)-rgb);
    return encodeRGB(fitGamut(p3,p3Y(p3)));
}

vec3 srgbOutput(vec3 p3) {
    vec3 c=linearize(p3);
    return encodeRGB(fitGamut(toSRGB*c,p3Y(c)));
}
vec3 linearP3(vec3 srgb) {
    return srgb*mat3(
        .82246197,.17753803,0.,
        .03319420,.96680580,0.,
        .01708263,.07239744,.91051993);
}
vec3 p3Output(vec3 srgb) {
    return encodeRGB(linearP3(linearize(clamp(srgb,0.,1.))));
}
vec4 deliver(vec3 c,float a) {
    return vec4(toScreen?c*a:c,a);
}

// Near the camera limits, multiple clipped channels can turn a neutral
// reflection magenta. Protect saturated objects with one bright channel.
vec3 blendHighlights(vec3 c,vec3 raw,float strength) {
    vec3 v=raw/sensorLimit;
    float high=peak(v);
    if(high<=.96||strength==0.)return c;
    float second=v.r+v.g+v.b-high-min(v.r,min(v.g,v.b));
    float weight=smoothstep(.96,.999,high)*mix(.18,1.,smoothstep(.35,.9,second));
    return mix(c,vec3(p3Y(c)),strength*weight);
}

vec3 sceneColor(vec3 camera,vec3 raw,vec2 coord,vec3 original,out float maskAlpha) {
    vec3 c=developCamera(camera);
    maskAlpha=0.;
    // Blend color only where a photosite channel is approaching saturation.
    // Luminance comes from the measured channels. No invented spatial detail.
    c=blendHighlights(c,raw,rawAdjust.z);
    for(int i=0;i<6;i++){
        if(i>=maskCount)break;
        float w=maskWeights[i];
        if(i==overlay)maskAlpha=w;
        if(shape[i].w>.5&&w>0.)c=localLight(c,corrections[i],localTone[i],w);
    }
    if(rawAdjust.x!=0.||rawAdjust.y!=0.){
        float muted=1.-clamp((peak(c)-min(c.x,min(c.y,c.z)))/max(.02,peak(c)),0.,1.);
        c=mix(vec3(p3Y(c)),c,(1.+rawAdjust.x)*(1.+rawAdjust.y*muted*muted));
    }
    return creative(renderTone(applyProfile(c),tone));
}
`
