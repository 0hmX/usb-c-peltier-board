import { Circle, Point, Polygon } from "@flatten-js/core"
import type { Point2 } from "./types"

export const disk = ({ x, y }: Point2, radius: number) => new Polygon(new Circle(new Point(x, y), radius))
