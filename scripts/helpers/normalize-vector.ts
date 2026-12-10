export const normalizeVector = (v: number[]) => v.map(n => n / Math.hypot(...v))
