export type MessrsMemoryEntry = {
  id: string;
  name: string;
  lines: string[];
  usageCount: number;
  lastUsedAt: number;
};

const MAX_MEMORY_ENTRIES = 500;
const MIN_NAME_LENGTH = 3;

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanMessrsLines(messrsLines: string[]): string[] {
  return messrsLines
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
}

function createMemoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `messrs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function upsertMessrsMemory(
  entries: MessrsMemoryEntry[],
  messrsLines: string[],
  now = Date.now(),
): MessrsMemoryEntry[] {
  const cleaned = cleanMessrsLines(messrsLines);
  const firstLine = cleaned[0];
  if (!firstLine || firstLine.length < MIN_NAME_LENGTH) {
    return entries;
  }

  const key = normalizeKey(firstLine);
  const existingIndex = entries.findIndex((entry) => normalizeKey(entry.name) === key);

  let next: MessrsMemoryEntry[];
  if (existingIndex !== -1) {
    const existing = entries[existingIndex];
    if (!existing) {
      return entries;
    }
    const linesChanged =
      existing.lines.length !== cleaned.length ||
      existing.lines.some((line, idx) => line !== cleaned[idx]);

    const updated: MessrsMemoryEntry = {
      ...existing,
      name: firstLine,
      lines: cleaned,
      usageCount:
        linesChanged || now - existing.lastUsedAt > 30_000
          ? existing.usageCount + 1
          : existing.usageCount,
      lastUsedAt: now,
    };
    next = entries.map((entry, idx) => (idx === existingIndex ? updated : entry));
  } else {
    const created: MessrsMemoryEntry = {
      id: createMemoryId(),
      name: firstLine,
      lines: cleaned,
      usageCount: 1,
      lastUsedAt: now,
    };
    next = [created, ...entries];
  }

  return next
    .sort((a, b) => b.usageCount - a.usageCount || b.lastUsedAt - a.lastUsedAt)
    .slice(0, MAX_MEMORY_ENTRIES);
}

export function searchMessrsMemory(
  entries: MessrsMemoryEntry[],
  query: string,
  limit = 6,
): MessrsMemoryEntry[] {
  const normalizedQuery = normalizeKey(query);
  if (!normalizedQuery) {
    return [...entries]
      .sort((a, b) => b.usageCount - a.usageCount || b.lastUsedAt - a.lastUsedAt)
      .slice(0, limit);
  }

  const scored: Array<{ entry: MessrsMemoryEntry; score: number }> = [];
  for (const entry of entries) {
    const nameLower = entry.name.toLowerCase();
    const fullLower = entry.lines.join(' ').toLowerCase();

    if (nameLower.startsWith(normalizedQuery)) {
      scored.push({ entry, score: 3 });
    } else if (nameLower.includes(normalizedQuery)) {
      scored.push({ entry, score: 2 });
    } else if (fullLower.includes(normalizedQuery)) {
      scored.push({ entry, score: 1 });
    }
  }

  return scored
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.entry.usageCount - a.entry.usageCount ||
        b.entry.lastUsedAt - a.entry.lastUsedAt,
    )
    .slice(0, limit)
    .map((item) => item.entry);
}

export function removeMessrsMemoryEntry(
  entries: MessrsMemoryEntry[],
  id: string,
): MessrsMemoryEntry[] {
  return entries.filter((entry) => entry.id !== id);
}
