import type { CopperNetContext } from "./types"

export function namedNet(id: string, { elementsById, expected }: CopperNetContext) {
  const name = elementsById.get(id)?.name
  return expected.groups.find(group => group.nets.includes(name))?.nets.join(",")
}
