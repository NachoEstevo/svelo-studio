import {maxPatchPoints,patchBounds,patchModes} from '../lib/patch.js'

// A 145 × 16 RGBA32F texture (36.25 KiB) holds every repair, at any image
// size. Each row starts with metadata, then 8-segment groups led by bounds.
const stride = 1 + 9*Math.ceil(maxPatchPoints/8)

export function createPatches(gl,u) {
  const texture=gl.createTexture()
  gl.uniform1i(u.patchPaths,11)
  gl.activeTexture(gl.TEXTURE0+11)
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,stride,16)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.activeTexture(gl.TEXTURE0)

  const cache=[]
  const row=new Float32Array(4*stride)
  // Paths are immutable. A source drag changes only the first texel.
  function bind(s,i) {
    const old=cache[i], path=s.path
    // Auto has no manual displacement. Reuse those two floats for the
    // sensor fit. Modes 0 and -1 preserve both earlier repair algorithms.
    const detail=s.mode==='auto' && s.wireDetail
    const signal=detail && s.wireSignal
    const dx=signal?signal[1]:s.sx-s.x, dy=signal?signal[2]:s.sy-s.y
    // Reserve -3..-4 for measured width and opacity. Imported three-value
    // wire profiles keep their original -1..-2 correction in the shader.
    const mode=signal?.length===4 ? -3-signal[0] : detail ? -1-(signal?.[0]||0) : patchModes.indexOf(s.mode)
    if(old?.path===path && old.dx===dx && old.dy===dy && old.mode===mode) return old.bounds
    const segments=Math.max(1,path.length-1)
    row.set([segments,mode,dx,dy])
    let end=4
    if(old?.path!==path) {
      for(let j=0;j<segments;j++) {
        if(!(j%8)) {
          row.set(patchBounds(path.slice(j,j+9)),end)
          end+=4
        }
        row.set(path[j],end)
        row.set(path[j+1]||path[j],end+2)
        end+=4
      }
    }
    gl.activeTexture(gl.TEXTURE0+11)
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,i,end/4,1,gl.RGBA,gl.FLOAT,row)
    gl.activeTexture(gl.TEXTURE0)
    const bounds=old?.path===path?old.bounds:patchBounds(path)
    cache[i]={path,dx,dy,mode,bounds}
    return bounds
  }
  return {bind,dispose:()=>gl.deleteTexture(texture)}
}

export const patchShader = `
uniform highp sampler2D patchPaths;
const float wireReach=2.6;

bool outsidePath(vec2 p,vec4 bounds,float radius) {
    vec2 delta=max(bounds.xy-p,p-bounds.zw)*sourceSize;
    return max(delta.x,delta.y)>radius;
}

// Test capsules directly in sensor pixels. An analytic footprint avoids
// resolution-dependent brush stamps and seams between export tiles.
float patchDistance(int index,int count,vec2 p,float radius,out vec2 normal,out vec2 delta,out int nearest) {
    nearest=-1;
    float best=radius*radius;
    normal=vec2(0.);
    delta=vec2(0.);
    for(int j=0;j<count;j+=8) {
        int base=1+j+j/8;
        vec4 bounds=texelFetch(patchPaths,ivec2(base,index),0);
        if(outsidePath(p,bounds,radius))continue;
        for(int k=0;k<8;k++) {
            if(j+k>=count)break;
            vec4 seg=texelFetch(patchPaths,ivec2(base+k+1,index),0);
            vec2 v=(seg.zw-seg.xy)*sourceSize;
            vec2 u=(p-seg.xy)*sourceSize;
            float len2=dot(v,v);
            vec2 d=u-v*clamp(dot(u,v)/max(len2,1e-12),0.,1.);
            float dist=dot(d,d);
            if(dist<best) {
                nearest=j+k;
                best=dist;
                delta=d;
                normal=len2>0.?vec2(-v.y,v.x)*inversesqrt(len2):vec2(0.);
            }
        }
    }
    return sqrt(best)/radius;
}

vec4 patchRead(vec2 p) {
    if(any(lessThan(p,vec2(0.))) || any(greaterThan(p,sourceSize))) return vec4(0.);
#ifdef PATCH_SECOND_WINDOW
    vec2 q=p-sampleRect.xy;
    if(all(greaterThanEqual(q,vec2(.5))) && all(lessThanEqual(q,sampleRect.zw-.5)))
        return textureLod(samplePhoto,q/sampleRect.zw,0.);
    if(sampleRect.z>0. && (any(lessThan(p,sourceRect.xy)) || any(greaterThan(p,sourceRect.xy+sourceRect.zw))))
        return textureLod(samplePhoto,q/sampleRect.zw,0.);
#endif
    return textureLod(photo,(p-sourceRect.xy)/sourceRect.zw,0.);
}

// Estimate the change needed at the same offset across the stroke on a
// nearby section. Use both banks so a light gradient does not bias it.
vec4 wireDifference(vec2 p,vec2 n,float reach,float side) {
    vec4 a=patchRead(p-n*(reach+side));
    vec4 b=patchRead(p+n*(reach-side));
    vec4 v=patchRead(p);
    return vec4(mix(a.rgb,b.rgb,.5+.5*side/reach)-v.rgb,min(min(a.a,b.a),v.a));
}

// At a textured edge, copying a different strip can erase a fine feature.
// Drop the highest and lowest of four estimates per channel. If the mark
// is faint and the two banks disagree, apply this change to the texture
// already under the wire. Opaque wires still need the replacement strip.
vec3 preserveDetail(vec2 pixel,vec2 n,float reach,float side,float radius,vec3 target,float cost) {
    vec2 t=vec2(-n.y,n.x)*radius;
    vec4 a=wireDifference(pixel-t*wireReach,n,reach,side);
    vec4 b=wireDifference(pixel-t*.95,n,reach,side);
    vec4 c=wireDifference(pixel+t*.95,n,reach,side);
    vec4 d=wireDifference(pixel+t*wireReach,n,reach,side);
    if(min(min(a.a,b.a),min(c.a,d.a))<.99)return target;
    vec3 middleA=max(min(a.rgb,b.rgb),min(c.rgb,d.rgb));
    vec3 middleB=min(max(a.rgb,b.rgb),max(c.rgb,d.rgb));
    vec3 estimate=.5*(middleA+middleB);
    vec3 value=patchRead(pixel).rgb;
    float weight=smoothstep(.009,.04,cost)*smoothstep(.015,.15,length(target-value-estimate))
                *(1.-smoothstep(.16,.38,length(estimate)));
    return mix(target,value+estimate,weight);
}

float clearReach(vec2 p,vec2 n,vec3 core,float radius,float reach) {
    float inner=max(.52*radius,1.5);
    vec4 a=patchRead(p+n*inner),b=patchRead(p+n*reach);
    float ratio=length(a.rgb-core)/(.02+length(a.rgb-b.rgb));
    return mix(reach,inner+.9,smoothstep(1.45,4.,ratio)*a.a*b.a);
}

// Compare small opposing strips across the stroke. Prefer the shortest
// crossing unless the surrounding structure continues along another slope.
// A tap has no tangent, so search a half-circle of directions instead.
float autoPatch(vec2 pixel,float radius,vec2 normal,vec2 delta,bool wireDetail,vec4 signal,out vec2 donor,out vec3 bias) {
    bool roundSpot=dot(normal,normal)<.5;
    float reach=max(1.16*radius,radius+.85);
    float neg=reach,pos=reach;
    if(!roundSpot && radius>2.3) {
        vec2 foot=pixel-dot(delta,normal)*normal;
        vec3 core=patchRead(foot).rgb;
        neg=clearReach(foot,-normal,core,radius,reach);
        pos=clearReach(foot,normal,core,radius,reach);
    }
    float best=1e6;
    vec3 target=vec3(0.),base=vec3(0.);
    vec2 axis=vec2(0.);
    donor=pixel;
    bias=vec3(0.);
    for(int j=-4;j<=4;j++) {
        float slope=roundSpot?0.:float(j)*.375;
        float angle=float(j)*.349066;
        vec2 n=roundSpot?vec2(cos(angle),sin(angle)):normal;
        vec2 t=vec2(-n.y,n.x);
        vec2 dir=n+t*slope;
        float side=dot(delta,n);
        vec2 a=pixel-(neg+side)*dir;
        vec2 b=pixel+(pos-side)*dir;
        vec4 lo=patchRead(a),hi=patchRead(b);
        if(min(lo.a,hi.a)<.01) {
            if(best>10. && max(lo.a,hi.a)>.01) {
                best=10.;
                donor=lo.a>hi.a?a:b;
                base=target=lo.a>hi.a?lo.rgb:hi.rgb;
            }
            continue;
        }
        vec2 span=t*max(.35*radius,1.);
        vec4 lm=patchRead(a-span),lp=patchRead(a+span);
        vec4 hm=patchRead(b-span),hp=patchRead(b+span);
        vec3 l=lo.rgb+.18*((lm.rgb-lo.rgb)*lm.a+(lp.rgb-lo.rgb)*lp.a);
        vec3 h=hi.rgb+.18*((hm.rgb-hi.rgb)*hm.a+(hp.rgb-hi.rgb)*hp.a);
        float cost=length(l-h)+.008*abs(slope)+.2*(length(lm.rgb-hm.rgb)*lm.a*hm.a+
                   length(lp.rgb-hp.rgb)*lp.a*hp.a)+.5*(1.-min(lo.a,hi.a));
        if(cost>=best)continue;
        best=cost;
        target=mix(l,h,clamp((side+neg)/(pos+neg),0.,1.));
        donor=side<0.?a:b;
        base=side<0.?lo.rgb:hi.rgb;
        axis=n;
    }
    if(best>10.)return 0.;
    // Interpolation alone stretches a single row of grain into a stripe.
    // Carry a local high-frequency residual from a parallel, clean strip.
    if(best<10.) {
        vec2 offset=round(axis*(2.55*radius+1.));
        vec4 a=patchRead(pixel-offset),b=patchRead(pixel+offset);
        bool first=length(a.rgb-target)-a.a<length(b.rgb-target)-b.a;
        vec2 p=first?pixel-offset:pixel+offset;
        vec4 src=first?a:b;
        if(src.a>.99) {
            vec2 stepX=vec2(clamp(radius*.3,1.,3.),0.);
            vec2 stepY=stepX.yx;
            vec4 avg=.25*(patchRead(p-stepX)+patchRead(p+stepX)+patchRead(p-stepY)+patchRead(p+stepY));
            vec3 band=src.rgb-avg.rgb;
            float accept=(1.-smoothstep(.04,.23,length(avg.rgb-target)))*
                         (1.-smoothstep(.08,.25,length(band)))*step(.99,avg.a);
            target+=band*accept;
            if(accept>.5) { donor=p; base=src.rgb; }
        }
    }
    // Skip taps, round caps and the outside of sharp bends. The tangent
    // through those pixels does not track the mark.
    if(wireDetail && !roundSpot && best<10. && abs(dot(delta,vec2(normal.y,-normal.x)))<.01) {
        float side=dot(delta,normal);
        if(best>.009) target=preserveDetail(pixel,normal,reach,side,radius,target,best);
        // If a strip would replace a strong edge under a faint wire, keep
        // the visible texture and undo the estimated loss of light instead.
        if(signal.w>0.) {
            vec3 trace=patchRead(pixel).rgb;
            float coverage=clamp(.5*(1.+signal.w)-abs(side),0.,min(1.,signal.w));
            float amount=signal.z*coverage;
            vec3 recovered=clamp((trace-vec3(signal.y*amount))/max(.1,1.-amount),0.,1.);
            float weight=signal.x*(1.-smoothstep(.62,.9,amount));
            weight*=smoothstep(.012,.08,length(target-recovered));
            target=mix(target,recovered,weight);
        } else if(signal.x>0.) {
            vec3 trace=patchRead(pixel).rgb;
            vec3 encoded=sceneLinear?sqrt(max(trace,vec3(0.))):trace;
            float falloff=1.1*(1.-smoothstep(.15,.89,abs(side)/radius));
            vec3 estimate=max(encoded+(vec3(signal.y)+signal.z*encoded)*falloff,vec3(0.));
            float weight=sceneLinear?smoothstep(.008,.045,length(sqrt(max(target,vec3(0.)))-estimate))
                                    :smoothstep(.025,.12,length(target-estimate));
            target=mix(target,sceneLinear?estimate*estimate:estimate,weight*signal.x);
        }
    }
    bias=target-base;
    // At textured borders, keep sites that already match the undamaged
    // side better than the mark at the center. Use the whole footprint in
    // smooth areas so a faint, antialiased edge cannot survive the repair.
    float shoulder=smoothstep(.18,.49,length(delta)/radius)*smoothstep(.005,.025,best);
    if(shoulder<=0.)return 1.;
    vec3 v=patchRead(pixel).rgb;
    vec3 center=patchRead(pixel-delta).rgb;
    vec4 edge=patchRead(pixel+normalize(delta)*clamp(.28*radius,1.,4.));
    float inner=length(v-center),outer=length(v-edge.rgb);
    float confidence=smoothstep(-.05,.62,(inner-outer)/(inner+outer+.015));
    float textureAmount=smoothstep(.02,.105,length(edge.rgb-target));
    return 1.-shoulder*confidence*textureAmount*edge.a;
}

// Match the light and color at both boundaries of the actual stroke. Manual
// Clone bypasses this step and uses the translated source without changes.
vec3 patchMatch(vec2 pixel,vec2 shift,float radius,vec2 n,vec2 delta) {
    if(dot(n,n)<.5)n=vec2(1.,0.);
    float reach=max(radius*1.16,radius+.75);
    float d=dot(delta,n);
    vec3 sum=vec3(0.);
    float total=0.;
    for(int j=0;j<6;j++) {
        float side=j<3?-1.:1.;
        vec2 p=pixel+(side*reach-d)*n+vec2(-n.y,n.x)*(float(j%3-1)*radius*.55);
        vec4 dest=patchRead(p),src=patchRead(p+shift);
        float w=dest.a*src.a*(1.+side*d/reach);
        sum+=w*(dest.rgb-src.rgb);
        total+=w;
    }
    return sum/max(total,.001);
}

// Only borrow the profile around a bend if the outer sample still falls
// within one radius of the adjoining segment. Reject a reversal outright.
bool tracksWire(int index,int count,int nearest,vec2 pixel,vec2 n,float radius) {
    vec4 seg=texelFetch(patchPaths,ivec2(2+nearest+nearest/8,index),0);
    vec2 t=vec2(n.y,-n.x);
    for(int side=-1;side<=1;side+=2) {
        vec2 end=(side<0?seg.xy:seg.zw)*sourceSize;
        float dist=dot(end-pixel,t)*float(side);
        if(dist>=wireReach*radius)continue;
        int i=nearest+side;
        if(i<0 || i>=count)continue;
        vec4 adjacent=texelFetch(patchPaths,ivec2(2+i+i/8,index),0);
        vec2 d=(adjacent.zw-adjacent.xy)*sourceSize;
        if(dot(t,d)<0. || abs(dot(n,d))*(wireReach*radius-dist)>length(d)*radius)return false;
    }
    return true;
}

float patchSource(int index,vec2 p,vec4 settings,float radius,out vec2 source,out vec3 bias) {
    vec4 meta=texelFetch(patchPaths,ivec2(0,index),0);
    vec2 normal,delta;
    int nearest;
    float r=patchDistance(index,int(meta.x),p,radius,normal,delta,nearest);
    // sqrt(radius²) / radius can round below 1 on a miss. Do not run
    // the strip search across the entire bounding box of a diagonal.
    if(nearest<0 || r>=1.)return 0.;
    float alpha=(1.-smoothstep(1.-max(.001,settings.y),1.,r))*settings.z;
    vec2 pixel=p*sourceSize;
    if(meta.y<=0.) {
        vec2 donor;
        bool detail=meta.y<0. && tracksWire(index,int(meta.x),nearest,pixel,normal,radius);
        vec4 signal=meta.y<=-3.?vec4(-meta.y-3.,meta.zw,settings.w):vec4(-meta.y-1.,meta.zw,0.);
        alpha*=autoPatch(pixel,radius,normal,delta,detail,signal,donor,bias);
        source=donor/sourceSize;
    } else {
        source=p+meta.zw;
        if(any(lessThan(source,vec2(0.))) || any(greaterThan(source,vec2(1.))))return 0.;
        bias=vec3(0.);
        if(meta.y==1. && settings.w>0.)
            bias=settings.w*patchMatch(pixel,meta.zw*sourceSize,radius,normal,delta);
    }
    return alpha;
}
`
