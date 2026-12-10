import type * as THREE from "three"

type CaptureFn = () => string | null

let captureFn: CaptureFn | null = null

/** GarageScene registers a renderer-backed capture while it is mounted. */
export function registerCapture(fn: CaptureFn | null) {
  captureFn = fn
}

/** Render one fresh frame and read it back as a PNG data URL. */
export function captureTruckImage(): string | null {
  return captureFn ? captureFn() : null
}

export function makeCapture(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): CaptureFn {
  return () => {
    try {
      gl.render(scene, camera)
      return gl.domElement.toDataURL("image/png")
    } catch {
      return null
    }
  }
}
