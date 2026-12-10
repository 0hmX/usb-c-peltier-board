import Device from "../../index.circuit"
import { renderFixture } from "./render-fixture"

let assembly: ReturnType<typeof renderFixture> | undefined
export const assemblyFixture = () => assembly ??= renderFixture(<Device schematicDisabled />)
