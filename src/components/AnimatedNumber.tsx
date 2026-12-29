interface AnimatedNumberProps {
  value: number;
  duration?: number;
  formatter?: (val: number) => string;
}

/**
 * Instant zero-jank numeric display.
 * Kept as a thin wrapper to avoid 60fps React re-render loops across KPI cards.
 */
export function AnimatedNumber({ value, formatter }: AnimatedNumberProps) {
  const safeVal = Number.isFinite(value) ? value : 0;
  return <>{formatter ? formatter(safeVal) : safeVal}</>;
}
