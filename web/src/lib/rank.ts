export interface Scored {
  name: string;
  score?: number;
}

export interface Ranked {
  name: string;
  score: number;
  rank: number;
}

export function ranking(teams: Scored[]): Ranked[] {
  const rows = teams
    .map((t) => ({ name: t.name, score: t.score || 0 }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'th', { numeric: true }));
  let rank = 0;
  let prev: number | null = null;
  return rows.map((r) => {
    if (r.score !== prev) {
      rank++;
      prev = r.score;
    }
    return { ...r, rank };
  });
}
