import type { Circuit } from "tscircuit"
import { boardFixture } from "./board-fixture"
import { sourceNetUnion } from "./source-net-union"
import type { Union } from "./union"

export let generalPd: { circuit: InstanceType<typeof Circuit>; union: Union }

export async function loadGeneralPd() {
  const circuit = await boardFixture()
  generalPd ??= { circuit, union: sourceNetUnion(circuit) }
}
