import { cloneElement, isValidElement, type ReactNode } from "react"

/** Keep logical traces and every via; omit only the slow native copper primitives. */
export function withoutPhysicalCopper(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(withoutPhysicalCopper)
  if (!isValidElement<Record<string, ReactNode>>(node)) return node
  if (typeof node.type === "function") return withoutPhysicalCopper((node.type as (props: Record<string, ReactNode>) => ReactNode)(node.props))
  if (node.type === "pcbtrace" || node.type === "copperpour") return null
  const props = { ...node.props }
  for (const [key, prop] of Object.entries(props)) {
    if (key === "children" || isValidElement(prop) || (Array.isArray(prop) && prop.some(isValidElement)))
      props[key] = withoutPhysicalCopper(prop)
  }
  return cloneElement(node, props)
}
