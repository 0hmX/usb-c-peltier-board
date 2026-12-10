import { GeneralPdDriverBoard } from "../../src/board/general-pd"
import { renderFixture } from "./render-fixture"

let board: ReturnType<typeof renderFixture> | undefined
export const boardFixture = () => board ??= renderFixture(<GeneralPdDriverBoard schematicDisabled />)
