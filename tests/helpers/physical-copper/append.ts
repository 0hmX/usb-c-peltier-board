export const append = <Key, Entry>(map: Map<Key, Entry[]>, { key, entry }: { key: Key; entry: Entry }) =>
  map.set(key, [...map.get(key) ?? [], entry])
