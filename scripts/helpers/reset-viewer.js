export function resetViewer({ camera, controls, center, distance }) {
  camera.position.set(center.x - distance * 0.36, distance * 0.74, center.z + distance * 0.7)
  controls.target.copy(center)
  controls.update()
}
