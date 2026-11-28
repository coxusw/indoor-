// Compact, name-independent near-even constructions with equal field time for both keepers. Times are whole seconds.
// Player indices 0..n-3 are field players; n-2/n-1 are the two keepers.
// General position restrictions / kickoff locks are handled by the optimizer.
export function compactRotation(n: number) {
  const m = n - 2,
    g0 = m,
    g1 = m + 1;
  const all = Array.from({ length: m }, (_, i) => i);
  const except = (...missing: number[]) =>
    all.filter((p) => !missing.includes(p));
  const range = (a: number, b: number) => all.slice(a, b);
  let minutes: number[] = [],
    fields: number[][] = [];
  switch (n) {
    case 7:
      minutes = [21, 21];
      fields = [
        [...all, g1],
        [...all, g0],
      ];
      break;
    case 8:
      minutes = [6.0, 6.0, 6.0, 3.0, 3.0, 6.0, 6.0, 6.0];
      fields = [
        [1, 2, 3, 4, 5, 7],
        [0, 2, 3, 4, 5, 7],
        [0, 1, 3, 4, 5, 7],
        [0, 1, 2, 3, 4, 5],
        [0, 1, 2, 3, 4, 5],
        [0, 1, 2, 4, 5, 6],
        [0, 1, 2, 3, 5, 6],
        [0, 1, 2, 3, 4, 6],
      ];
      break;
    case 9:
      minutes = [8.4, 8.4, 4.2, 4.2, 8.4, 8.4];
      fields = [
        [2, 3, 4, 5, 6, 8],
        [0, 1, 3, 4, 5, 6],
        [0, 1, 2, 4, 5, 6],
        [0, 1, 2, 4, 5, 6],
        [0, 1, 2, 3, 5, 6],
        [0, 1, 2, 3, 4, 7],
      ];
      break;
    case 10:
      minutes = [14, 7, 7, 14];
      fields = [
        [0, 1, 2, 3, 4, g1],
        range(2, 8),
        range(2, 8),
        [0, 1, 5, 6, 7, g0],
      ];
      break;
    case 11:
      minutes = [13.0, 8.0, 9.0, 8.0, 4.0];
      fields = [
        [0, 1, 2, 3, 4, 10],
        [0, 1, 5, 6, 7, 8],
        [2, 5, 6, 7, 8, 9],
        [3, 4, 5, 6, 7, 8],
        [0, 1, 2, 3, 4, 9],
      ];
      break;
    case 12:
      minutes = [6, 6, 9, 9, 6, 6];
      fields = [
        [0, 1, 2, 3, 4, 11],
        [0, 1, 2, 3, 5, 6],
        [4, 5, 6, 7, 8, 9],
        [4, 5, 6, 7, 8, 9],
        [0, 1, 2, 3, 7, 8],
        [0, 1, 2, 3, 9, 10],
      ];
      break;
    case 13:
      minutes = [10.5, 10.5, 10.5, 10.5];
      fields = [
        [0, 1, 2, 3, 4, 12],
        [0, 1, 5, 6, 7, 8],
        [2, 3, 5, 6, 9, 10],
        [4, 7, 8, 9, 10, 11],
      ];
      break;
    case 14:
      minutes = [6, 12, 3, 3, 12, 6];
      fields = [
        [0, 1, 2, 10, 11, g1],
        [3, 4, 5, 6, 7, g1],
        [6, 7, 8, 9, 10, 11],
        [6, 7, 8, 9, 10, 11],
        [0, 1, 2, 8, 9, g0],
        [3, 4, 5, 10, 11, g0],
      ];
      break;
    case 15:
      minutes = [9, 6, 6, 6, 6, 9];
      fields = [
        [...range(0, 5), g1],
        except(0, 1, 2, 3, 4, 5, 6),
        except(0, 1, 2, 3, 4, 7, 8),
        except(0, 1, 2, 3, 4, 9, 10),
        except(0, 1, 2, 3, 4, 11, 12),
        [...range(0, 5), g0],
      ];
      break;
    default:
      return undefined;
  }
  // Highest-priority kickoff candidates get the starting patterns, retaining the
  // seeded attendance-adjusted fairness ranking calculated by the engine.
  const patterns = all
    .slice()
    .sort((a, b) =>
      fields.reduce(
        (score, f, i) =>
          score +
          (Number(f.includes(b)) - Number(f.includes(a))) *
            2 ** (fields.length - i),
        0,
      ),
    );
  const canonical = (p: number) => (p >= m ? p : patterns.indexOf(p));
  let elapsed = 0;
  return fields.map((field, i) => {
    const keeper = elapsed < 1260 ? 0 : 1;
    const seconds = Math.round(minutes[i] * 60);
    elapsed += seconds;
    return { seconds, field: field.map(canonical), keeper };
  });
}
