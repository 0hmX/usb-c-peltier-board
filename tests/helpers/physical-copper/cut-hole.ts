import { type Polygon } from "@flatten-js/core"

export function cutHole(outer: Polygon, hole: Polygon) {
  const orientation = outer.faces.values().next().value!.orientation()
  for (const boundary of hole.faces) {
    const face = outer.addFace(boundary.shapes)
    if (face.orientation() === orientation) face.reverse()
  }
  return outer
}
