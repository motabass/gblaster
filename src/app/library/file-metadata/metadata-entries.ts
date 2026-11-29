export interface MetadataEntry {
  path: string;
  value: string;
}

function scalarMetadataValue(value: unknown): string | undefined {
  if (value instanceof ArrayBuffer) return `ArrayBuffer (${value.byteLength} bytes)`;
  if (ArrayBuffer.isView(value)) return `${value.constructor.name} (${value.byteLength} bytes)`;
  if (value instanceof Blob) return `Blob (${value.type || 'unknown type'}, ${value.size} bytes)`;
  if (value instanceof Date) return value.toString();
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' && value === '' ? '""' : String(value);
  }
  return undefined;
}

/**
Converts metadata to text without expanding potentially large binary values.
*/
export function metadataEntries(metadata: unknown): MetadataEntry[] {
  const entries: MetadataEntry[] = [];

  function visit(value: unknown, path: string, ancestors: Set<object>): void {
    const scalar = scalarMetadataValue(value);
    if (scalar !== undefined) {
      entries.push({ path, value: scalar });
      return;
    }
    if (value === null || typeof value !== 'object') return;
    if (ancestors.has(value)) {
      entries.push({ path, value: '[Circular reference]' });
      return;
    }
    if (Array.isArray(value) && value.length > 0 && value.every((item) => item === null || typeof item !== 'object')) {
      entries.push({ path, value: Array.from(value, scalarMetadataValue).join(', ') });
      return;
    }
    const children = Object.entries(value);
    if (children.length === 0) {
      entries.push({ path, value: Array.isArray(value) ? '[]' : '{}' });
      return;
    }
    const nextAncestors = new Set(ancestors).add(value);
    for (const [key, child] of children) {
      const objectPath = path ? `${path}.${key}` : key;
      const childPath = Array.isArray(value) ? `${path}[${key}]` : objectPath;
      visit(child, childPath, nextAncestors);
    }
  }

  if (metadata !== null && typeof metadata === 'object' && Object.keys(metadata).length === 0) return entries;
  visit(metadata, '', new Set());
  return entries;
}
