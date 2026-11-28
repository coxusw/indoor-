// Compact, name-independent equal-time constructions. Times are whole seconds.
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
      minutes = [21, 21];
      fields = [all, all];
      break;
    case 9:
      minutes = [9, 6, 6, 3, 9, 9];
      fields = [
        [...except(0, 1), g1],
        except(5),
        except(6),
        [...except(5, 6), g0],
        except(2),
        [...except(3, 4), g0],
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
      minutes = [14, 7, 7, 14];
      fields = [
        range(0, 6),
        range(3, 9),
        range(3, 9),
        [...range(0, 3), ...range(6, 9)],
      ];
      break;
    case 12:
      minutes = [8.4, 8.4, 4.2, 12.6, 8.4];
      fields = [
        range(0, 6),
        [...range(0, 4), 6, 7],
        range(4, 10),
        range(4, 10),
        [...range(0, 4), 8, 9],
      ];
      break;
    case 13:
      minutes = [7, 14, 7, 14];
      fields = [
        [0, 1, 2, 3, 4, g1],
        [0, 1, 2, 5, 6, 7],
        range(5, 11),
        [3, 4, 8, 9, 10, g0],
      ];
      break;
    case 14:
      minutes = [21, 21];
      fields = [range(0, 6), range(6, 12)];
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
