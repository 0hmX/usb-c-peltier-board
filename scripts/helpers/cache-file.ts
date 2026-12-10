import { createHash } from "node:crypto"
import { join } from "node:path"

export function cacheFile(key: string, cacheDir: string) {
  const prefix = key.replace(/[^a-zA-Z0-9]/g, "_").slice(-10)
  return join(cacheDir, `${prefix}-${createHash("md5").update(key).digest("hex")}.json`)
}
