import type { CopperNetContext, CopperNode, CopperRootId } from "./types";
import { declaredNet } from "./declared-net"

export function copperNet({ node, root }: { node: CopperNode; root: CopperRootId }, ctx: CopperNetContext) {
  const { rootNets, elementsById } = ctx
  const actual = rootNets.get(root)
  // A unique physically anchored net always overrides replayed metadata.
  // For an open/shorted intermediate candidate only, declarations distinguish
  // intended same-net islands. Opens, shorts and floating copper still fail.
  return actual?.length === 1 ? actual[0] : declaredNet(elementsById.get(node.id.split(":segment")[0]!), ctx)
}
