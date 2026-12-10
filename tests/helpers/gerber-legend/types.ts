export type P = { x: number; y: number }
export type Opening = { kind: "disk"; a: P; b: P; r: number } | { kind: "poly"; points: P[]; r: number }
export type Stroke = { a: P; b: P; r: number }
