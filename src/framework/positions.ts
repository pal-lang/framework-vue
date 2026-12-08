import type { Position } from "@pal-lang/sdk/lang";

/** JavaScript string offsets to the scanner's one-based line and column. */
export function positions(text: string): (offset: number) => Position {
  const lines = [0];
  for (const newline of text.matchAll(/\r\n|\n|\r/g)) lines.push(newline.index + newline[0].length);
  return (offset) => {
    let lo = 0;
    let hi = lines.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (lines[mid]! <= offset) lo = mid;
      else hi = mid;
    }
    return { line: lo + 1, col: offset - lines[lo]! + 1 };
  };
}
