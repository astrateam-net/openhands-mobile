// A unified line diff for the phone's diff view. The runtime returns both sides
// of a file (GitDiff: original / modified), not a patch, so the lines are
// compared here: common prefix and suffix are trimmed, the rest goes through an
// LCS table. Past MAX_CELLS the middle is shown as removed-then-added.

export type DiffLine =
  | { kind: "same" | "add" | "del"; text: string; oldNo: number | null; newNo: number | null }
  | { kind: "skip"; count: number };

const MAX_CELLS = 2_000_000;
const CONTEXT = 3;

function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function diffLines(original: string, modified: string): DiffLine[] {
  const a = splitLines(original);
  const b = splitLines(modified);

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const raw: Array<{ kind: "same" | "add" | "del"; text: string; oldNo: number | null; newNo: number | null }> = [];
  for (let i = 0; i < start; i += 1) raw.push({ kind: "same", text: a[i]!, oldNo: i + 1, newNo: i + 1 });

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;

  if (n * m > MAX_CELLS) {
    midA.forEach((text, i) => raw.push({ kind: "del", text, oldNo: start + i + 1, newNo: null }));
    midB.forEach((text, j) => raw.push({ kind: "add", text, oldNo: null, newNo: start + j + 1 }));
  } else {
    // lcs[i][j] = LCS length of midA[i..] and midB[j..], flattened.
    const width = m + 1;
    const lcs = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        lcs[i * width + j] =
          midA[i] === midB[j]
            ? lcs[(i + 1) * width + j + 1]! + 1
            : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && midA[i] === midB[j]) {
        raw.push({ kind: "same", text: midA[i]!, oldNo: start + i + 1, newNo: start + j + 1 });
        i += 1;
        j += 1;
      } else if (j < m && (i >= n || lcs[i * width + j + 1]! > lcs[(i + 1) * width + j]!)) {
        raw.push({ kind: "add", text: midB[j]!, oldNo: null, newNo: start + j + 1 });
        j += 1;
      } else {
        raw.push({ kind: "del", text: midA[i]!, oldNo: start + i + 1, newNo: null });
        i += 1;
      }
    }
  }

  const tailOffsetA = endA;
  const tailOffsetB = endB;
  for (let k = 0; k < a.length - endA; k += 1) {
    raw.push({ kind: "same", text: a[tailOffsetA + k]!, oldNo: tailOffsetA + k + 1, newNo: tailOffsetB + k + 1 });
  }

  // Keep CONTEXT unchanged lines around each change; fold the rest.
  const keep = raw.map(() => false);
  raw.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let k = Math.max(0, index - CONTEXT); k <= Math.min(raw.length - 1, index + CONTEXT); k += 1) keep[k] = true;
  });
  const out: DiffLine[] = [];
  let skipped = 0;
  raw.forEach((line, index) => {
    if (keep[index]) {
      if (skipped) out.push({ kind: "skip", count: skipped });
      skipped = 0;
      out.push(line);
    } else {
      skipped += 1;
    }
  });
  if (skipped && out.length) out.push({ kind: "skip", count: skipped });
  return out;
}
