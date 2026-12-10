import type { ExpectedConnectivity } from "./source-connectivity"

export const pinGroupNets = (groups: ExpectedConnectivity["groups"], pin: string) =>
  groups.find(group => group.ports.includes(pin))?.nets
