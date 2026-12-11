import { lineAlphabet, strokeWidthRatio } from "@tscircuit/alphabet"
import { readGerber } from "./read-gerber"

type Label = { text: string; font_size: number }

export function gerberTextBlocks(gerber: string, labels: readonly Label[]) {
  const apertures = gerber.match(/^%ADD[^\r\n]*\*%$/gm) ?? []
  const diameters = new Map([...gerber.matchAll(/^%ADD(\d+)C,([\d.]+)\*%$/gm)]
    .map(([, aperture, diameter]) => [aperture, Number(diameter)]))
  const blocks = gerber.split(/^D(\d+)\*$/m)
  let next = 1
  return labels.map(label => {
    const glyphStrokes = [...label.text.replace("−", "-")]
      .reduce((count, character) => count + (lineAlphabet[character]?.length ?? 0), 0)
    const diameter = label.font_size * strokeWidthRatio
    // The exporter emits one aperture selection followed by all the strokes for a text element.
    // Other footprint artwork can appear before, between, or after text blocks.
    for (let index = next; index + 1 < blocks.length; index += 2) {
      const aperture = blocks[index]!
      const block = blocks[index + 1]!
      if (Math.abs((diameters.get(aperture) ?? 0) - diameter) > 1e-6) continue
      if ([...block.matchAll(/^X-?\d+Y-?\d+D01\*$/gm)].length !== glyphStrokes) continue
      next = index + 2
      return readGerber(`${apertures.join("\n")}\nD${aperture}*\n${block.trimStart()}`).strokes
    }
    return []
  })
}
