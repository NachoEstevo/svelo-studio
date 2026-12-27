import {createSky} from './sky.js'
import {createCube} from './cube.js'
import {bindRawDetail} from './raw-detail.js'
import {uploadP3} from './p3.js'
import {createScene,creativeGrade} from './scene.js'
import {createOptics} from './optics.js'
import {createBrushes} from './brush.js'
import {uploadRaw} from '../lib/raw-upload.js'
import {createProof} from './proof.js'
import {bindPoints} from './points.js'
import { fragment, vertex } from './shaders.js'

const colorKeys = [
  'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
  'temperature', 'tint', 'vibrance', 'saturation', 'hsl', 'curves', 'grading', 'balance', 'lutId', 'lutAmount', 'calibration',
]

function compile(gl, program, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  gl.attachShader(program, shader)
  gl.deleteShader(shader)
  return shader
}

export function createTexture(gl, target = gl.TEXTURE_2D) {
  const texture = gl.createTexture()
  gl.bindTexture(target, texture)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
  return texture
}

export function upload(gl, texture, image) {
  if(image.raw16)return uploadRaw(gl,texture,image)
  if(image.p3)return uploadP3(gl,texture,image)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  if (gl.getError() !== gl.NO_ERROR) throw Error('Unable to upload the photo to the GPU.')
}

// Both downsampled histogram and tiled export use byte RGBA readback targets.
export function createTarget(gl, floating=false) {
  const frame = gl.createFramebuffer()
  const buffer = gl.createRenderbuffer()
  let w = 0, h = 0, pixels
  return {
    bind(width, height) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      if (w === width && h === height) return
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
      gl.renderbufferStorage(gl.RENDERBUFFER, floating?gl.RGBA32F:gl.RGBA8, width, height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, buffer)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw Error('There isn’t enough graphics memory to process this image.')
      }
      w = width
      h = height
      pixels = floating ? new Float32Array(w*h*4) : new Uint8Array(w*h*4)
    },
    read() {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame)
      gl.readPixels(0, 0, w, h, gl.RGBA, floating?gl.FLOAT:gl.UNSIGNED_BYTE, pixels)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
        throw Error('Unable to read the processed image from the GPU.')
      }
      return pixels
    },
    dispose() {
      gl.deleteFramebuffer(frame)
      gl.deleteRenderbuffer(buffer)
    },
  }
}

function masks(gl, uniforms, items) {
  const count = Math.min(items?.length || 0, 6)
  gl.uniform1i(uniforms.maskCount, count)
  if (!count) return
  const limits=[], falloff=[]
  const positions = [], shape = [], corrections = [], shadows = []
  for (let i = 0; i < count; ++i) {
    const m = items[i]
    positions.push(m.x, m.y, m.dx, m.dy)
    const r=m.range
    limits.push(...(r?[r.low/100,r.high/100,r.hue*Math.PI/180,r.width*Math.PI/180]:[0,0,0,0]))
    falloff.push((r?.softness??50)/100)
    shape.push(m.type==='brush'?2:+(m.type === 'linear'), (m.feather ?? 100) / 100, +!!m.invert, +(m.enabled !== false))
    corrections.push(m.exposure || 0, (m.contrast || 0) / 100, (m.saturation || 0) / 100, (m.temperature || 0) / 100)
    shadows.push((m.shadows || 0) / 100)
  }
  gl.uniform4fv(uniforms.limits,limits)
  gl.uniform1fv(uniforms.falloff,falloff)
  gl.uniform4fv(uniforms.positions, positions)
  gl.uniform4fv(uniforms.shape, shape)
  gl.uniform4fv(uniforms.corrections, corrections)
  gl.uniform1fv(uniforms.shadows, shadows)
}

export function createPipeline(gl, engine) {
  const program = gl.createProgram()
  const vert = compile(gl, program, gl.VERTEX_SHADER, vertex)
  const frag = compile(gl, program, gl.FRAGMENT_SHADER, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw Error(gl.getShaderInfoLog(vert) || gl.getShaderInfoLog(frag) || gl.getProgramInfoLog(program))
  }
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  const u = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < count; ++i) {
    const { name } = gl.getActiveUniform(program, i)
    u[name.replace('[0]', '')] = gl.getUniformLocation(program, name)
  }
  gl.uniform1i(u.photo, 0)
  gl.uniform1i(u.colors, 1)
  gl.activeTexture(gl.TEXTURE1)
  const lattice = createTexture(gl, gl.TEXTURE_3D)
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGB16F, 33, 33, 33)
  gl.activeTexture(gl.TEXTURE0)
  const brushes=createBrushes(gl,u)
  const sky=createSky(gl,u)
  const optics=createOptics(gl,u)
  const proof=createProof(gl,u)
  const scene=createScene(gl,u,engine)
  const cube=createCube(gl,u)
  let lastColors, lastPrecision, preciseLattice

  function draw(texture, settings, view, input, tile, options = {}) {
    const base=cube.bind(settings,input,options)
    const grade=input.scene?creativeGrade(base.grade):base.grade
    scene.bind(input.scene,settings,options,!!grade)
    bindRawDetail(gl,u,engine,input,settings,options)
    const key = grade&&JSON.stringify(colorKeys.map(name => grade[name]))
    const precise=!!options.preciseGrade
    gl.uniform1i(u.preciseGrade,precise)
    if (grade&&(key!==lastColors||precise!==lastPrecision)) {
      const {data, grid} = engine.renderLut(grade)
      gl.uniform3fv(u.gridBreaks, grid.subarray(0, 3))
      gl.uniform4fv(u.gridScale, grid.subarray(4))
      gl.activeTexture(gl.TEXTURE1)
      // Keep the interactive lattice intact. texelFetch uses nearest samplers
      // and needs no float-filtering extension for the full-precision lattice.
      if (precise&&!preciseLattice) {
        preciseLattice=createTexture(gl,gl.TEXTURE_3D)
        gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
        gl.texStorage3D(gl.TEXTURE_3D,1,gl.RGB32F,33,33,33)
      }
      gl.bindTexture(gl.TEXTURE_3D,precise?preciseLattice:lattice)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 33, 33, 33, gl.RGB, gl.FLOAT, data)
      gl.activeTexture(gl.TEXTURE0)
      lastPrecision = precise
      lastColors = key
    }
    const { crop, ratio, matrix, width, height } = view
    const { texture: textureAmount = 0, denoise = 0, sharpen = 0, clarity = 0,
      dehaze = 0, vignette = 0, grain = 0 } = settings
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform2f(u.sourceSize, input.width, input.height)
    gl.uniform4f(u.sourceRect, input.x, input.y, input.w, input.h)
    gl.uniform2f(u.outputSize, width, height)
    gl.uniform4f(u.crop, crop.x, crop.y, crop.w, crop.h)
    gl.uniform4f(u.tile, tile.x, tile.y, tile.w, tile.h)
    gl.uniformMatrix2fv(u.inverseTransform, false, matrix)
    gl.uniform1f(u.aspect, ratio)
    gl.uniform1f(u.clarityRadius, Math.max(5, Math.min(input.width, input.height) * 0.009))
    gl.uniform4f(u.detail, denoise / 100, sharpen / 100, textureAmount / 100, clarity / 100)
    gl.uniform2f(u.sharpening, settings.radius ?? 1, (settings.masking ?? 0) / 100)
    gl.uniform3f(u.effects, dehaze / 100, vignette / 100, grain / 100)
    gl.uniform1i(u.readback, !!options.readback)
    gl.uniform1i(u.clipping, options.clipping === true ? 3 : options.clipping || 0)
    gl.uniform1f(u.split, options.split || 0)
    gl.uniform1i(u.overlay, options.maskOverlay ?? -1)
    masks(gl, u, settings.masks)
    brushes.bind(settings.masks||[],ratio)
    sky.bind(settings,ratio)
    bindPoints(gl,u,settings,{...options,wide:base.wide})
    proof.bind(options.proof)
    gl.uniform2f(u.grainShape,settings.grainSize??1,(settings.roughness??50)/100)
    gl.viewport(0, 0, tile.w, tile.h)
    optics.bind(settings)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  function dispose() {
    brushes.dispose()
    sky.dispose()
    optics.dispose()
    proof.dispose()
    scene.dispose()
    cube.dispose()
    gl.deleteTexture(lattice)
    if(preciseLattice)gl.deleteTexture(preciseLattice)
    gl.deleteProgram(program)
  }

  return { draw, dispose }
}
