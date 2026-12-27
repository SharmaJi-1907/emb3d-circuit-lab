export interface Findable {
  readonly name: string;
  readonly words?: readonly string[];
}

/** The items that hold every word typed, best first. Words in the name count more than search words. */
export function find<T extends Findable>(items: readonly T[], query: string): T[] {
  const asked = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!asked.length) return [...items];
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const name = item.name.toLowerCase();
    const inName = name.split(/[^\p{L}\p{N}]+/u);
    let score = 0;
    const fits = asked.every((word) => {
      if (name.startsWith(word)) score += 8;
      else if (inName.some((w) => w.startsWith(word))) score += 6;
      else if (item.words?.some((w) => w.toLowerCase() === word)) score += 5;
      else if (item.words?.some((w) => w.toLowerCase().startsWith(word))) score += 3;
      else if (word.length > 2 && name.includes(word)) score += 2;
      else return false;
      return true;
    });
    if (fits) scored.push({ item, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.item);
}
