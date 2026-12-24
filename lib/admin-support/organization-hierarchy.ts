export function createsOrganizationCycle(
  proposedParentId: string,
  editedUnitId: string,
  parentById: ReadonlyMap<string, string | null>,
): boolean {
  const visited = new Set<string>();
  let cursor: string | null = proposedParentId;

  while (cursor) {
    if (cursor === editedUnitId || visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentById.get(cursor) ?? null;
  }

  return false;
}
