// The revenue estimate uses a game's average place over the last 7 daily Top
// Earning lists, so say so wherever that differs from the place shown.
export function AvgPlace({ rank, effRank, className = "text-xs text-muted-foreground" }: { rank: number; effRank: number | null; className?: string }) {
  if (effRank === null || Math.round(effRank) === rank) return null;
  return <span className={`tabular-nums ${className}`}>avg #{Math.round(effRank)} over 7 lists</span>;
}
