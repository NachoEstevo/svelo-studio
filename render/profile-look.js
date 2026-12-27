import {PROFILE_SAMPLES} from '../engine/look.js'
import {mapTexture} from './huesat.js'

// One look table and one sampled natural spline. Neither texture needs to
// change while adjusting temperature, tint or exposure.
export function createProfileLook(gl,u) {
  const look=mapTexture(gl,7)
  gl.uniform1i(u.profileTable,look.unit)
  const target=gl.TEXTURE_2D,texture=gl.createTexture()
  gl.activeTexture(gl.TEXTURE8)
  gl.bindTexture(target,texture)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(target,key,gl.NEAREST)
  gl.texImage2D(target,0,gl.R32F,1,1,0,gl.RED,gl.FLOAT,null)
  gl.uniform1i(u.profileCurve,8)
  gl.activeTexture(gl.TEXTURE0)
  let loaded
  function bind(profile) {
    gl.uniform1i(u.useProfileCurve,!!profile?.curve)
    if(profile?.look) {
      look.upload(profile.look.tables)
      gl.uniform4i(u.profileSize,...profile.look.dims,profile.look.encoding)
    } else gl.uniform4i(u.profileSize,0,0,0,0)
    if(!profile)return
    gl.uniformMatrix3fv(u.profileIn,false,profile.toProPhoto)
    gl.uniformMatrix3fv(u.profileOut,false,profile.fromProPhoto)
    if(!profile.curve||loaded===profile.curve)return
    gl.activeTexture(gl.TEXTURE8)
    gl.texImage2D(target,0,gl.R32F,2048,PROFILE_SAMPLES/2048,0,gl.RED,gl.FLOAT,profile.curve)
    gl.activeTexture(gl.TEXTURE0)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to upload the profile tone curve.')
    loaded=profile.curve
  }
  return {bind,dispose(){look.dispose();gl.deleteTexture(texture)}}
}

export const profileLookShader=`
uniform highp sampler2DArray profileTable;
uniform highp sampler2D profileCurve;
uniform ivec4 profileSize;
uniform mat3 profileIn, profileOut;
uniform bool useProfileCurve;

float profilePoint(int i) {
    return texelFetch(profileCurve,ivec2(i & 2047,i >> 11),0).r;
}

float profileValue(float x) {
    float pos=sqrt(x)*${PROFILE_SAMPLES-1}.;
    int i=min(${PROFILE_SAMPLES-2},int(pos));
    return mix(profilePoint(i),profilePoint(i+1),pos-float(i));
}

// Hue-preserving RGB tone response in ProPhoto D50. Interpolate the
// middle channel between the two mapped extremes, keeping signed residuals.
vec3 curveDelta(vec3 inputRGB) {
    float scale=max(1.,peak(inputRGB));
    vec3 c=max(inputRGB,0.)/scale;
    float lo=min(c.r,min(c.g,c.b)),hi=peak(c);
    float a=profileValue(lo)-lo,b=profileValue(hi)-hi;
    float slope=hi>lo?(b-a)/(hi-lo):0.;
    return scale*(a+slope*(c-lo));
}

vec3 applyProfile(vec3 p3) {
    if(profileSize.x==0&&!useProfileCurve)return p3;
    vec3 p=profileIn*p3;
    vec3 d=vec3(0.);
    if(profileSize.x>0)d=mapDelta(profileTable,profileSize,0.,p);
    if(useProfileCurve)d+=curveDelta(p+d);
    return p3+profileOut*d;
}
`
