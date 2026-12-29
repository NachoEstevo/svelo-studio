import {noiseReading} from '../lib/raw-detail.js'
import {noiseNetwork} from './raw-noise-network.js'

export function bindRawDetail(gl,u,engine,input,s,options) {
  const {scene,sensor,width} = input
  const color = scene?.whiteBalanceSource==='monochrome' ? 0 : s.colorNoise||0
  const enabled = !!(scene && s.rawDetail && (s.denoise||color||s.sharpen))
  gl.uniform1i(u.adaptiveDetail,enabled)
  gl.uniform1i(u.showDetailMask,!!(enabled && s.sharpen && options.screen && options.detailMask))
  const guided=enabled&&s.denoise&&scene.whiteBalanceSource!=='monochrome'&&
    s.points?.some(p=>p.enabled&&p.skin&&p.recoverTexture&&p.amount)
  gl.uniform1i(u.guidedTexture,!!guided)
  gl.uniform1i(u.aiDenoise,!!(enabled&&s.aiDenoise&&s.denoise&&s.noiseDetail!==100))
  gl.uniform1i(u.signalDetail,!!(enabled&&s.signalDetail&&s.denoise&&s.noiseScale&&
    s.noiseDetail!==100&&scene.whiteBalanceSource!=='monochrome'))
  if (!enabled) return
  const {luma,chroma,confidence} = noiseReading(engine,sensor)
  // Box resampling lowers noise energy. Retain a little more than the
  // independent-pixel estimate because demosaicing correlates nearby sites.
  const ratio = Math.min(1,width/(sensor.naturalWidth||sensor.width))
  const scale = Math.sqrt(ratio)
  gl.uniform4f(u.noiseModel,Math.min(luma*confidence,.03)*scale,
    Math.min(chroma*confidence,.04)*scale,scale,scene.xtrans?1:0)
  gl.uniform2f(u.noiseControls,color/100,(s.noiseDetail??50)/100)
  const amount=s.denoise||color?(s.noiseScale||0)/100:0
  const broad=amount?noiseReading(engine,sensor,true):null
  const weight=broad?broad.confidence*scale:0
  const skin=s.protectSkin&&scene.whiteBalanceSource!=='monochrome'
  gl.uniform4f(u.broadNoise,Math.min(.025,(broad?.luma||0)*weight),
    Math.min(.035,(broad?.chroma||0)*weight),amount,
    skin?1:0)
  gl.uniform1i(u.skinRefine,!!(skin&&s.denoise&&s.skinRefine))
}

export const rawDetailShader = `
uniform bool adaptiveDetail, showDetailMask, skinRefine, guidedTexture, signalDetail, aiDenoise;
uniform vec4 noiseModel; // luma sigma, chroma sigma, sampling scale, X-Trans
uniform vec2 noiseControls; // color amount, detail preservation
uniform vec4 broadNoise; // coarse luma/chroma sigma, multiscale, skin protection

float cameraLight(vec3 c) { return dot(c,vec3(.25,.5,.25)); }

vec3 cameraBands(vec3 c) {
    float y=cameraLight(c);
    return vec3(y,c.rb-y);
}

// Use a neighborhood average in the original camera profile. Hue alone
// cannot identify a person. Gate gently and keep chroma filtering intact.
float skinWeight(vec3 bands) {
    vec3 rgb=bands.x+vec3(bands.y,-.5*(bands.y+bands.z),bands.z);
    vec3 c=toSRGB*(asShot*rgb);
    vec2 slope=vec2(c.r-c.g,c.g-c.b)/max(c.r,.002);
    return smoothstep(.06,.22,slope.x)*(1.-smoothstep(.64,.85,slope.x))*
           smoothstep(-.05,.1,slope.y)*(1.-smoothstep(.36,.56,slope.y));
}

// The inner 5×5 pass separates a fine residual from a local base.
// Spread the second pass across 13×13 native sites with bilinear taps.
// Range decisions use the base, so an isolated noisy center cannot
// veto the removal of a larger patch of color noise around it.
vec3 broadBands(vec2 uv,vec2 stepUV,vec3 base,vec2 sigma,vec2 amount) {
    vec2 tolerance=max(sigma*.55,broadNoise.xy);
    vec2 span=tolerance*mix(6.,2.2,noiseControls.y);
    vec2 inverseVar=1./(span*span);
    vec3 total=vec3(0.);
    vec2 norm=vec2(1.);
    for(int i=0;i<25;i++){
        if(i==12)continue;
        vec2 v=vec2(i%5-2,i/5-2);
        vec2 p=sign(v)*max(abs(v)*3.-.5,vec2(0.));
        vec4 site=textureLod(photo,uv+stepUV*p,0.);
        vec3 d=cameraBands(site.rgb)-base;
        float y=d.x*d.x;
        vec2 distance2=vec2(y,.5*dot(d.yz,d.yz))*inverseVar;
        distance2.y+=.5*y*min(inverseVar.x,inverseVar.y);
        vec2 weight=site.a/((1.+.23*dot(v,v))*(1.+distance2*distance2));
        total+=weight.xyy*d;
        norm+=weight;
    }
    return total*(amount/norm).xyy;
}

${noiseNetwork}
${denoiseShader(false)}
${denoiseShader(true)}

// A symmetric inner ring produces the luminance band. On X-Trans, test
// that a similar gradient persists across a second, wider neighborhood.
// An alternating pixel pattern has little coherent directional response.
float sharpenCamera(vec2 uv,vec2 stepUV,float center,float cleaned,out float gate) {
    vec2 radius=stepUV*sharpening.x;
    float lo=center,hi=center,mean=0.;
    vec2 inner=vec2(0.),outer=vec2(0.);
    for(int i=0;i<9;i++){
        if(i==4)continue;
        vec2 v=vec2(i%3-1,i/3-1);
        float w=i%2==1?2.:1.;
        float y=cameraLight(textureLod(photo,uv+radius*v,0.).rgb);
        mean+=w*y;
        inner+=w*v*(y-center);
        lo=min(lo,y);
        hi=max(hi,y);
        if(noiseModel.w>0.){
            float broad=cameraLight(textureLod(photo,uv+stepUV*min(4.,1.7*sharpening.x)*v,0.).rgb);
            outer+=w*v*(broad-center);
        }
    }
    float contrast=hi-lo;
    float sigma=max(noiseModel.x,.00025*noiseModel.z);
    float mask=sharpening.y;
    float threshold=mask*(.035+abs(center)*.22+sigma*4.);
    gate=smoothstep(threshold*.35,threshold+sigma*2.,contrast);
    float support=.08;
    if(noiseModel.w>0.) {
        float direction=dot(inner,outer)/max(16.*contrast*contrast,.00000001);
        gate*=smoothstep(.008,.45,direction);
        support=.025;
    }
    // Avoid adding back the high-frequency component just removed.
    float band=cleaned-mean/12.;
    float strength=detail.y*gate*(1.-.6*detail.x);
    float delta=clamp(band*1.55*strength,-.085,.085);
    float margin=contrast*support;
    return clamp(delta,min(0.,lo-cleaned-margin),max(0.,hi-cleaned+margin));
}

vec3 adaptiveFilter(vec2 uv,vec2 stepUV,vec3 color,out float recovered) {
    recovered=0.;
    vec3 bands=cameraBands(color);
    vec3 clean=bands;
    if(!showDetailMask&&(detail.x>0.||noiseControls.x>0.))
        clean=skinRefine||guidedTexture||signalDetail||aiDenoise?cleanRefined(uv,stepUV,bands,recovered):cleanBands(uv,stepUV,bands);
    float gate=0.;
    if(detail.y>0.)clean.x+=sharpenCamera(uv,stepUV,bands.x,clean.x,gate);
    vec3 d=clean-bands;
    vec3 delta=vec3(d.y,-.5*(d.y+d.z),d.z)+d.x;
    // Preserve measured clipping and the input for channel reconstruction.
    vec3 level=color/sensorLimit;
    float protectedSite=smoothstep(.95,.998,max(level.x,max(level.y,level.z)));
    if(showDetailMask)return vec3(gate*(1.-protectedSite));
    // Small-signal dL/L = dY/(3Y) in OKLab. Floor the denominator in
    // deep shadow and taper out before sensor clipping.
    recovered*=(1.-.55*detail.y*gate)*(1.-protectedSite)/(3.*max(.004,clean.x));
    return max(vec3(0.),color+delta*(1.-protectedSite));
}
`

// Specialize at shader build time. Adding the inner sum to the old loop
// changes rounding in 16-bit exports even when refinement is switched off.
// A uniform selects one path for the entire draw, with the same texture taps.
function denoiseShader(refine) {
  return `
// Separate range weights for brightness and chroma. Even at equal
// brightness a strong red/blue boundary should block color averaging.
vec3 ${refine?'cleanRefined':'cleanBands'}(vec2 uv,vec2 stepUV,vec3 center${refine?',out float recovered':''}) {
    ${refine?'recovered=0.;':''}
    float preserve=noiseControls.y;
    vec2 amount=vec2(detail.x,noiseControls.x);
    vec2 floorSigma=vec2(.00065,.0009)+vec2(.006,.009)*amount*amount;
    vec2 sigma=max(noiseModel.xy,floorSigma*noiseModel.z);
    vec2 span=sigma*mix(5.8,1.65,preserve)*(.75+.5*amount);
    vec2 inverseVar=1./(span*span);
    vec3 sum=vec3(0.);
    vec2 count=vec2(1.);
    vec2 nearEnergy=vec2(0.),farEnergy=vec2(0.);
    vec3 localSum=vec3(0.);
    ${refine?'float innerSum=0.;':''}
    vec2 slope=vec2(0.);
    for(int i=0;i<25;i++){
        if(i==12)continue;
        vec2 offset=vec2(i%5-2,i/5-2);
        vec4 sampleRGB=textureLod(photo,uv+stepUV*offset,0.);
        vec3 d=cameraBands(sampleRGB.rgb)-center;
        localSum+=d;
        slope+=offset*d.x;
        float spatial=sampleRGB.a/(1.+.38*dot(offset,offset));
        float dy=d.x*d.x;
        float dc=dot(d.yz,d.yz)*.5;
        vec2 energy=vec2(dy,dc);
        if(dot(offset,offset)<3.) {
            nearEnergy+=energy;
            ${refine?'innerSum+=(i%2==1?2.:1.)*d.x;':''}
        } else farEnergy+=energy;
        vec2 dist=energy*inverseVar;
        // The chroma pass also respects brightness edges, with a wider
        // tolerance so luminance grain does not pin a colored speck.
        dist.y+=dy*min(inverseVar.x,inverseVar.y)*.5;
        vec2 weight=spatial/(1.+dist*dist);
        count+=weight;
        sum+=weight.xyy*d;
    }
    // If the outer 16 sites differ more than the inner eight on average,
    // this is likely a coherent transition. Protect it per band.
    vec2 structure=smoothstep(vec2(.12),vec2(.7),1.-2.*nearEnergy/max(farEnergy,vec2(1e-10)));
    vec2 gain=amount*(1.-preserve*preserve*(.25+.65*structure));
    vec3 filtered=center+sum*(gain/count).xyy;
    if(broadNoise.z==0.&&broadNoise.w==0.${refine?'&&!guidedTexture&&!aiDenoise':''})return filtered;
    vec3 mean=localSum/25.;
    float skin=broadNoise.w*skinWeight(center+mean);
    float variance=(nearEnergy.x+farEnergy.x)/25.-mean.x*mean.x;
    float relative=(variance+dot(slope,slope)/1250.)/(sigma.x*sigma.x);
    // A smooth warm shadow needs the same cleanup as a neutral shadow.
    ${refine?`
    // Binomial 3×3 residual with double weight on axial neighbors.
    // A large residual relative to the wider patch suggests a speck.
    float fine=innerSum/16.;
    float isolated=smoothstep(.32,1.9,fine*fine/max(variance,1e-10));
    float guard=skin*smoothstep(.43,1.23,relative)*(skinRefine?1.-isolated:.72);`:
    'float guard=.72*skin*smoothstep(.43,1.23,relative);'}
    if(broadNoise.z>0.) {
        // Compare local variance and directional energy to the measured
        // noise floor. Keep fine strands and high-contrast woven texture.
        float textureGuard=smoothstep(.85,2.,relative)*(.76+.24*preserve);
        guard+=broadNoise.z*textureGuard*(1.-guard);
        vec2 strength=broadNoise.z*amount*(1.-.45*preserve*preserve);
        filtered+=broadBands(uv,stepUV,filtered,sigma,strength);
    }
    filtered.x=mix(filtered.x,center.x,guard);
    ${refine?`
    if(signalDetail) {
        // Reuse the 3×3 and 5×5 estimates. In a flat neighborhood move
        // toward the inner mean, bounded by the residual in that ring.
        float support=dot(slope,slope)/max(1250.*variance,1.25e-7);
        float direction=smoothstep(.12,.58,support);
        float missing=center.x-filtered.x;
        float remaining=clamp(fine+missing,min(0.,fine),max(0.,fine));
        float avoid=max(guard,.85*smoothstep(.5,2.,relative));
        float cleanup=remaining*(1.-direction)*(1.-structure.x)*(1.-avoid);
        // At a sustained edge restore only the part shared by the lost
        // signal and the inner-to-outer band. Ignore isolated specks.
        float band=1.35*(fine-mean.x);
        float ridge=clamp(band,min(0.,missing),max(0.,missing))*direction*structure.x*(1.-isolated);
        float response=smoothstep(.05,.25,broadNoise.z*amount.x)*(1.-smoothstep(.65,1.,preserve));
        filtered.x+=response*(cleanup+ridge);
    }
    if(aiDenoise) {
        // Estimate the removable fraction of the center-to-mean difference
        // from the same 25 sites. Limit smoothing to the residual left by Adaptive.
        float v=max(variance,1e-10);
        float power=mean.x*mean.x;
        float measured=max(noiseModel.x,.45*sigma.x);
        float fraction=noiseFraction(vec4(v/(v+2.*measured*measured),
            dot(slope,slope)/(1250.*v),nearEnergy.x/max(nearEnergy.x+farEnergy.x,1e-10),
            power/(power+v)));
        float residual=mean.x+center.x-filtered.x;
        float strength=amount.x*(1.-preserve*preserve)*(1.-.75*skin)*(1.-structure.x);
        filtered.x+=fraction*strength*clamp(residual,min(0.,mean.x),max(0.,mean.x));
    }
    // A point can protect fine structure under any illuminant. Pass only
    // the lost coherent signal forward. Keep the chroma pass unchanged.
    if(guidedTexture) {
        float slopePower=dot(slope,slope)/1250.;
        float support=smoothstep(.05,.32,slopePower/max(variance,1e-10));
        float contrast=length(slope)/(50.*max(.004,center.x+mean.x));
        float evidence=support*smoothstep(.013,.065,contrast)*smoothstep(.28,1.,relative)*(1.-isolated);
        float missing=center.x-filtered.x;
        float band=1.35*(fine-mean.x);
        recovered=clamp(band,min(0.,missing),max(0.,missing))*evidence;
    }`:''}
    return filtered;
}
`
}
