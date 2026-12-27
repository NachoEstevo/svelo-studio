import {noiseReading} from '../lib/raw-detail.js'

export function bindRawDetail(gl,u,engine,input,s,options) {
  const {scene,sensor,width} = input
  const color = scene?.whiteBalanceSource==='monochrome' ? 0 : s.colorNoise||0
  const enabled = !!(scene && s.rawDetail && (s.denoise||color||s.sharpen))
  gl.uniform1i(u.adaptiveDetail,enabled)
  gl.uniform1i(u.showDetailMask,!!(enabled && s.sharpen && options.screen && options.detailMask))
  if (!enabled) return
  const {luma,chroma,confidence} = noiseReading(engine,sensor)
  // Box resampling lowers noise energy. Retain a little more than the
  // independent-pixel estimate because demosaicing correlates nearby sites.
  const ratio = Math.min(1,width/(sensor.naturalWidth||sensor.width))
  const scale = Math.sqrt(ratio)
  gl.uniform4f(u.noiseModel,Math.min(luma*confidence,.03)*scale,
    Math.min(chroma*confidence,.04)*scale,scale,scene.xtrans?1:0)
  gl.uniform2f(u.noiseControls,color/100,(s.noiseDetail??50)/100)
}

export const rawDetailShader = `
uniform bool adaptiveDetail, showDetailMask;
uniform vec4 noiseModel; // luma sigma, chroma sigma, sampling scale, X-Trans
uniform vec2 noiseControls; // color amount, detail preservation

float cameraLight(vec3 c) { return dot(c,vec3(.25,.5,.25)); }

vec3 cameraBands(vec3 c) {
    float y=cameraLight(c);
    return vec3(y,c.rb-y);
}

// Separate range weights for brightness and chroma. Even at equal
// brightness a strong red/blue boundary should block color averaging.
vec3 cleanBands(vec2 uv,vec2 stepUV,vec3 center) {
    float preserve=noiseControls.y;
    vec2 amount=vec2(detail.x,noiseControls.x);
    vec2 floorSigma=vec2(.00065,.0009)+vec2(.006,.009)*amount*amount;
    vec2 sigma=max(noiseModel.xy,floorSigma*noiseModel.z);
    vec2 span=sigma*mix(5.8,1.65,preserve)*(.75+.5*amount);
    vec2 inverseVar=1./(span*span);
    vec3 sum=vec3(0.);
    vec2 count=vec2(1.);
    vec2 nearEnergy=vec2(0.),farEnergy=vec2(0.);
    for(int i=0;i<25;i++){
        if(i==12)continue;
        vec2 offset=vec2(i%5-2,i/5-2);
        vec4 sampleRGB=textureLod(photo,uv+stepUV*offset,0.);
        vec3 d=cameraBands(sampleRGB.rgb)-center;
        float spatial=sampleRGB.a/(1.+.38*dot(offset,offset));
        float dy=d.x*d.x;
        float dc=dot(d.yz,d.yz)*.5;
        vec2 energy=vec2(dy,dc);
        if(dot(offset,offset)<3.)nearEnergy+=energy;
        else farEnergy+=energy;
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
    return center+sum*(gain/count).xyy;
}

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

vec3 adaptiveFilter(vec2 uv,vec2 stepUV,vec3 color) {
    vec3 bands=cameraBands(color);
    vec3 clean=bands;
    if(!showDetailMask&&(detail.x>0.||noiseControls.x>0.)) clean=cleanBands(uv,stepUV,bands);
    float gate=0.;
    if(detail.y>0.)clean.x+=sharpenCamera(uv,stepUV,bands.x,clean.x,gate);
    vec3 d=clean-bands;
    vec3 delta=vec3(d.y,-.5*(d.y+d.z),d.z)+d.x;
    // Preserve measured clipping and the input for channel reconstruction.
    vec3 level=color/sensorLimit;
    float protectedSite=smoothstep(.95,.998,max(level.x,max(level.y,level.z)));
    if(showDetailMask)return vec3(gate*(1.-protectedSite));
    return max(vec3(0.),color+delta*(1.-protectedSite));
}
`
