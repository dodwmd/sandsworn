export interface RowSpec<Key, Item, Row> {
  keyOf(item: Item): Key;
  create(item: Item): Row;
  update(row: Row, item: Item): void;
  nodeOf(row: Row): HTMLElement;
}

function dropGone<Key, Item, Row>(
  rows: Map<Key, Row>,
  items: readonly Item[],
  spec: RowSpec<Key, Item, Row>,
): void {
  const live = new Set(items.map((item) => spec.keyOf(item)));
  for (const [key, row] of rows) {
    if (live.has(key)) continue;
    spec.nodeOf(row).remove();
    rows.delete(key);
  }
}

export function syncKeyedRows<Key, Item, Row>(
  list: HTMLElement,
  rows: Map<Key, Row>,
  items: readonly Item[],
  spec: RowSpec<Key, Item, Row>,
): void {
  dropGone(rows, items, spec);
  items.forEach((item, index) => {
    const key = spec.keyOf(item);
    const row = rows.get(key) ?? spec.create(item);
    rows.set(key, row);
    spec.update(row, item);
    const node = spec.nodeOf(row);
    if (list.children[index] !== node) list.insertBefore(node, list.children[index] ?? null);
  });
}
