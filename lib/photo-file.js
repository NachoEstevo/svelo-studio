import {isRaw} from './raw.js'

// File pickers and drag-and-drop do not always supply a MIME type.
export function isPhotoFile(file) {
  return isRaw(file)||/^image\/(jpeg|png|tiff|avif|webp|heic|heif)$/i.test(file.type)||
    /\.(jpe?g|png|tiff?|webp|avif|heic|heif)$/i.test(file.name)
}
