// Each layer stores one profile illuminant. Flattening S → H → V lets a
// long hue axis fit the minimum WebGL 2 limits. Exact texel fetches preserve
// float32 profile coefficients even on devices without float filtering.
export function mapTexture(gl,unit) {
  const target=gl.TEXTURE_2D_ARRAY
  const texture=gl.createTexture()
  gl.activeTexture(gl.TEXTURE0+unit)
  gl.bindTexture(target,texture)
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.texImage3D(target,0,gl.RGB32F,1,1,1,0,gl.RGB,gl.FLOAT,null)
  gl.activeTexture(gl.TEXTURE0)
  let loaded
  function upload(tables) {
    if(loaded===tables)return
    const cells=tables[0].length/3
    const w=Math.min(512,cells),h=Math.ceil(cells/w)
    const size=w*h*3
    const data=new Float32Array(size*tables.length)
    tables.forEach((table,i)=>data.set(table,i*size))
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.texImage3D(target,0,gl.RGB32F,w,h,tables.length,0,gl.RGB,gl.FLOAT,data)
    gl.activeTexture(gl.TEXTURE0)
    if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to upload the camera color map.')
    loaded=tables
  }
  return {unit,upload,dispose:()=>gl.deleteTexture(texture)}
}

export function createHueSatMaps(gl,u) {
  const original=mapTexture(gl,5),selected=mapTexture(gl,6)
  gl.uniform1i(u.originalMap,original.unit)
  gl.uniform1i(u.selectedMap,selected.unit)
  function bind(map,base) {
    if(!map){
      gl.uniform4i(u.selectedSize,0,0,0,0)
      return
    }
    const slot=map.tables===base?.tables?original:selected
    slot.upload(map.tables)
    gl.uniform1i(u.selectedMap,slot.unit)
    gl.uniform4i(u.selectedSize,...map.dims,map.encoding)
    gl.uniform1f(u.selectedWeight,map.tables.length===2?map.weight:0)
    gl.uniformMatrix3fv(u.selectedIn,false,map.toProPhoto)
    gl.uniformMatrix3fv(u.selectedOut,false,map.fromProPhoto)
  }
  function before(map) {
    if(!map){
      gl.uniform4i(u.originalSize,0,0,0,0)
      return
    }
    original.upload(map.tables)
    gl.uniform4i(u.originalSize,...map.dims,map.encoding)
    gl.uniform1f(u.originalWeight,map.tables.length===2?map.weight:0)
    gl.uniformMatrix3fv(u.originalIn,false,map.toProPhoto)
    gl.uniformMatrix3fv(u.originalOut,false,map.fromProPhoto)
  }
  return {before,bind,dispose(){original.dispose();selected.dispose()}}
}

export const hueSatShader=`
uniform highp sampler2DArray originalMap, selectedMap;
uniform ivec4 originalSize, selectedSize; // H, S, V, encoding
uniform float originalWeight, selectedWeight;
uniform mat3 originalIn, originalOut, selectedIn, selectedOut;

vec3 mapEntry(highp sampler2DArray table, int i, int layer) {
    return texelFetch(table,ivec3(i & 511,i >> 9,layer),0).rgb;
}

// Interpolate at two neighboring hues in one V slice. The hue seam joins
// the last bin directly to the first, with no duplicate endpoint.
vec3 mapSlice(highp sampler2DArray table, ivec2 rows, vec2 t, int layer) {
    vec3 a=mix(mapEntry(table,rows.x,layer),mapEntry(table,rows.x+1,layer),t.y);
    vec3 b=mix(mapEntry(table,rows.y,layer),mapEntry(table,rows.y+1,layer),t.y);
    return mix(a,b,t.x);
}

vec3 mapLight(highp sampler2DArray table, ivec2 rows, vec3 t, int stride, int layer) {
    vec3 a=mapSlice(table,rows,t.xy,layer);
    if(t.z==0.)return a;
    return mix(a,mapSlice(table,rows+stride,t.xy,layer),t.z);
}

vec3 mapLookup(highp sampler2DArray table, ivec3 size, float weight, vec3 hsv) {
    vec3 p=hsv*vec3(size.x,size.y-1,size.z-1);
    int h=int(p.x), s=min(int(p.y),size.y-2), v=int(p.z);
    vec3 t=p-vec3(h,s,v);
    if(h>=size.x)h=0; // fract of a tiny negative hue can round to one
    int stride=size.x*size.y;
    ivec2 rows=ivec2(h,h+1==size.x?0:h+1)*size.y+s+stride*v;
    if(weight==1.)return mapLight(table,rows,t,stride,1);
    vec3 a=mapLight(table,rows,t,stride,0);
    if(weight==0.)return a;
    return mix(a,mapLight(table,rows,t,stride,1),weight);
}

// DNG 1.7.1, chapter 6. Evaluate the SDR correction in linear ProPhoto
// D50. Carry signed residuals and linear headroom through the camera plan.
vec3 mapDelta(highp sampler2DArray table, ivec4 size, float weight, vec3 inputRGB) {
    vec3 rgb=max(inputRGB,0.);
    float top=peak(rgb), span=top-min(rgb.r,min(rgb.g,rgb.b));
    if(span<=1e-7*top)return vec3(0.);
    float h=rgb.r==top ? (rgb.g-rgb.b)/span :
            rgb.g==top ? (rgb.b-rgb.r)/span+2. : (rgb.r-rgb.g)/span+4.;
    h=fract(h/6.);
    float s=span/top, v=min(top,1.);
    bool encoded=size.z>1 && size.w==1;
    if(encoded)v=min(encodeRGB(vec3(v)).x,1.);
    vec3 adjustment=mapLookup(table,size.xyz,weight,vec3(h,s,v));
    if(all(equal(adjustment,vec3(0.,1.,1.))))return vec3(0.);
    h+=adjustment.x/360.;
    s=clamp(s*adjustment.y,0.,1.);
    v=clamp(v*adjustment.z,0.,1.);
    if(encoded)v=linearize(vec3(v)).x;
    vec3 ramp=clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);
    return max(top,1.)*v*mix(vec3(1.),ramp,s)-rgb;
}

vec3 developCamera(vec3 camera) {
    vec3 c=develop*camera;
    if(selectedSize.x>0)c+=selectedOut*mapDelta(selectedMap,selectedSize,selectedWeight,selectedIn*camera);
    return c;
}

vec3 originalCamera(vec3 camera) {
    vec3 c=asShot*camera;
    if(originalSize.x>0)c+=originalOut*mapDelta(originalMap,originalSize,originalWeight,originalIn*camera);
    return c;
}
`
