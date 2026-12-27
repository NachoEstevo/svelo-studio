import {maxPoints,oklch} from '../lib/points.js'

export function bindPoints(gl,u,settings,options) {
  const points=settings.points||[]
  const count=Math.min(maxPoints,points.length)
  gl.uniform1i(u.wide,!!options.wide)
  gl.uniform1i(u.pointCount,count)
  gl.uniform1i(u.rangeView,options.rangeView??-1)
  gl.uniform1i(u.baseOnly,!!options.baseOnly)
  const mono=settings.mono
  const sum=mono?.enabled?mono.red+mono.green+mono.blue:0
  gl.uniform3f(u.mono,...(sum?[mono.red/sum,mono.green/sum,mono.blue/sum]:mono?.enabled?[1/3,1/3,1/3]:[0,0,0]))
  if(!count)return
  const refs=[],ranges=[],shift=[],match=[]
  for(const p of points.slice(0,count)){
    refs.push(...oklch(p.rgb,p.space),p.mask)
    ranges.push(p.hueRange*Math.PI/180,p.chromaRange*.004,p.lightRange*.01,p.softness/100)
    shift.push(p.hue*Math.PI/180,p.chroma*.01,p.lightness*.0035,p.enabled?p.amount*.01:0)
    match.push(p.uniformHue*.01,p.uniformChroma*.01,p.uniformLight*.01,p.skin&&p.recoverTexture?1:0)
  }
  gl.uniform4fv(u.pointRef,refs)
  gl.uniform4fv(u.pointRange,ranges)
  gl.uniform4fv(u.pointShift,shift)
  gl.uniform4fv(u.pointMatch,match)
}

export const pointShader=`
uniform int pointCount, rangeView;
uniform bool baseOnly,wide,sourceP3;
uniform vec3 mono;
uniform vec4 pointRef[6], pointRange[6], pointShift[6];
uniform vec4 pointMatch[6];

vec3 linearize(vec3 c) {
    return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,lessThanEqual(c,vec3(.04045)));
}
vec3 encodeRGB(vec3 c) {
    return mix(1.055*pow(max(c,0.0),vec3(1./2.4))-.055,c*12.92,lessThanEqual(c,vec3(.0031308)));
}
vec3 polarLab(vec3 c,bool p3) {
    vec3 rgb=linearize(c);
    // P3 and sRGB share D65 and the transfer curve. Transform the linear
    // primaries for OKLab only. Keep negative coordinates until gamut fitting.
    if(p3) rgb=rgb*mat3(
        1.22494018,-.22494018,0.,
        -.04205695,1.04205695,0.,
        -.01963755,-.07863605,1.09827360);
    vec3 cone=pow(max(vec3(0.),rgb*mat3(
        .4122214708,.5363325363,.0514459929,
        .2119034982,.6806995451,.1073969566,
        .0883024619,.2817188376,.6299787005)),vec3(1./3.));
    vec3 lab=cone*mat3(
        .2104542553,.793617785,-.0040720468,
        1.9779984951,-2.428592205,.4505937099,
        .0259040371,.7827717662,-.808675766);
    float cStar=length(lab.yz);
    return vec3(lab.x,cStar,cStar<1e-6?0.:atan(lab.z,lab.y));
}
// Range masks always sample the original. Point Color samples the
// post-LUT image, whose primaries can be wider than the original.
vec3 polarLab(vec3 c) {return polarLab(c,sourceP3);}
vec3 linearLab(float l,vec2 ab) {
    vec3 c=vec3(l,ab)*mat3(
        1.,.3963377774,.2158037573,
        1.,-.1055613458,-.0638541728,
        1.,-.0894841775,-1.2914855480);
    vec3 rgb=(c*c*c)*mat3(
        4.0767416621,-3.3077115913,.2309699292,
        -1.2684380046,2.6097574011,-.3413193965,
        -.0041960863,-.7034186147,1.707614701);
    if(!wide)return rgb;
    return rgb*mat3(
        .82246197,.17753803,0.,
        .03319420,.96680580,0.,
        .01708263,.07239744,.91051993);
}
bool insideRGB(vec3 c) {
    return min(min(c.r,c.g),c.b)>=-.00001 && max(max(c.r,c.g),c.b)<=1.00001;
}
vec3 displayLCH(vec3 c) {
    float l=clamp(c.x,0.,1.);
    vec2 ab=max(c.y,0.)*vec2(cos(c.z),sin(c.z));
    vec3 rgb=linearLab(l,ab);
    if(!insideRGB(rgb)){
        // Contract chroma along a constant hue ray to protect saturated detail.
        float lo=0.,hi=1.;
        for(int n=0;n<7;n++){
            float t=.5*(lo+hi);
            if(insideRGB(linearLab(l,t*ab)))lo=t;else hi=t;
        }
        rgb=linearLab(l,lo*ab);
    }
    return encodeRGB(clamp(rgb,0.,1.));
}
float arc(float d) {
    return mod(d+3.14159265,6.28318531)-3.14159265;
}
float bandWeight(float d,float width,float soft) {
    return 1.-smoothstep(width*(1.-max(.001,soft)),width,abs(d));
}
float rangeWeight(vec3 c,vec3 ref,vec4 spread) {
    float hue=spread.x>=3.1415?1.:bandWeight(arc(c.z-ref.z),spread.x,spread.w);
    float chroma=bandWeight(c.y-ref.y,spread.y,spread.w);
    float light=bandWeight(c.x-ref.x,spread.z,spread.w);
    return hue*chroma*light*smoothstep(.001,.012,c.y);
}
vec3 pointColor(vec3 src,vec2 coord,vec3 source,float recovered,out float matte) {
    vec3 c=polarLab(src,wide),delta=vec3(0.);
    float coverage=0.;
    matte=0.;
    for(int i=0;i<6;i++){
        if(i>=pointCount)break;
        vec4 ref=pointRef[i],edit=pointShift[i];
        float w=rangeWeight(c,ref.xyz,pointRange[i]);
        int mask=int(ref.w);
        if(mask>=0) w*=mask<maskCount && shape[mask].w>.5 ? opacity(mask,coord,source):0.;
        if(i==rangeView) matte=w;
        if(w*edit.w<=0.)continue;
        vec3 unify=pointMatch[i].xyz;
        coverage=max(coverage,pointMatch[i].w*w*edit.w);
        // All ranges read the same base. Hue differences take the shortest arc.
        float targetC=mix(c.y,ref.y,unify.y)*(1.+edit.y);
        float lift=clamp(ref.x-c.x,-.09,.09)*unify.z*.55;
        delta+=w*edit.w*vec3(edit.z+lift,targetC-c.y,edit.x+arc(ref.z-c.z)*unify.x);
    }
    // Use the very same pre-correction range and mask as Show range.
    // Overlapping samples cannot restore the same texture twice.
    if(coverage>0.&&recovered!=0.) {
        // Leave headroom for red gels and deep shadows on either output.
        vec3 rgb=toSRGB*linearize(src);
        float floorRGB=min(rgb.x,min(rgb.y,rgb.z));
        float safe=smoothstep(.0008,.005,floorRGB)*(1.-smoothstep(.82,.98,c.x));
        float limit=mix(.005,.016,smoothstep(.29,.55,c.x));
        delta.x+=coverage*safe*clamp(c.x*recovered,-limit,limit);
    }
    return any(greaterThan(abs(delta),vec3(1e-7)))?displayLCH(c+delta):src;
}
`
