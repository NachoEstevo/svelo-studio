// RGB holds the paper simulation. Alpha marks Little CMS gamut alarms.
export const proofShader = `
uniform highp sampler3D proofTable;
uniform int proofMode;

vec3 proofColor(vec3 c) {
    if (proofMode == 0) return c;
    // The 65 knots are byte values round(255 * i / 64). The interval
    // from 128 to 131 is the only one with width 3 instead of 4.
    vec3 code = floor(clamp(c, 0.0, 1.0) * 255.0 + 0.5);
    vec3 index = (code + clamp((code - 128.0) / 3.0, 0.0, 1.0)) * 0.25;
    vec4 sampleColor = texture(proofTable, (index + 0.5) / 65.0);
    if (proofMode == 2) {
        // Flags are categorical. Never interpolate them like colors.
        float alarm = texelFetch(proofTable, ivec3(floor(index + 0.5)), 0).a;
        if (alarm > 0.83) return vec3(1.0, 0.78, 0.02);
        if (alarm > 0.5) return vec3(1.0, 0.0, 0.74);
        if (alarm > 0.16) return vec3(0.0, 0.87, 1.0);
    }
    return sampleColor.rgb;
}
`

export function createProof(gl, uniforms) {
  const texture = gl.createTexture()
  const target = gl.TEXTURE_3D
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(target, texture)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
    gl.texParameteri(target, axis, gl.CLAMP_TO_EDGE)
  }
  gl.texImage3D(target, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.uniform1i(uniforms.proofTable, 2)
  gl.activeTexture(gl.TEXTURE0)
  let loaded
  return {
    bind(proof) {
      if (proof?.table && loaded !== proof.table) {
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(target, texture)
        gl.texImage3D(target, 0, gl.RGBA8, 65, 65, 65, 0, gl.RGBA, gl.UNSIGNED_BYTE, proof.table)
        gl.activeTexture(gl.TEXTURE0)
        loaded = proof.table
      }
      gl.uniform1i(uniforms.proofMode, proof?.table ? (proof.gamut ? 2 : 1) : 0)
    },
    dispose() {
      gl.deleteTexture(texture)
      loaded = null
    },
  }
}
