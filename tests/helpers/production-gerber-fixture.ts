import { exportProductionGerbers } from "./export-production-gerbers"

// Copper, placement and legend assertions inspect the same live production export.
let productionGerbers: ReturnType<typeof exportProductionGerbers> | undefined
export const productionGerberFixture = () => productionGerbers ??= exportProductionGerbers()
