type UnionId = string

export class Union {
  private parents = new Map<UnionId, UnionId>()
  root(id: UnionId): UnionId {
    const parent = this.parents.get(id)
    if (!parent) { this.parents.set(id, id); return id }
    if (parent === id) return id
    const root = this.root(parent)
    this.parents.set(id, root)
    return root
  }
  join(ids: UnionId[]) {
    if (!ids.length) return
    const first = this.root(ids[0]!)
    for (const id of ids.slice(1)) this.parents.set(this.root(id), first)
  }
}
