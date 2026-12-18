export type HallSeatingRule = "one_per_team" | "sequential";

export type HallLayoutConfig = {
  benchCount: number;
  seatsPerBench: number;
  benchesPerRow: number;
  seatingRule: HallSeatingRule;
};

const LOCAL_LAYOUT_KEY = "induccion_hall_layouts_v1";

export function formatHallSeatLabel(benchNo: number, seatPos: number): string {
  return `B${String(benchNo).padStart(2, "0")}-S${String(seatPos).padStart(2, "0")}`;
}

export function parseHallSeatNo(
  seatNo: string | null | undefined,
  fallbackSeatsPerBench = 6
): { bench: number; seat: number } | null {
  if (!seatNo) return null;
  const m = String(seatNo).trim().match(/B(\d+)-S(\d+)/i);
  if (m) {
    return { bench: Math.max(1, Number(m[1])), seat: Math.max(1, Number(m[2])) };
  }
  const seq = String(seatNo).trim().match(/-(\d+)$/);
  if (seq) {
    const n = Math.max(1, Number(seq[1]));
    const spb = Math.max(1, fallbackSeatsPerBench);
    return {
      bench: Math.floor((n - 1) / spb) + 1,
      seat: ((n - 1) % spb) + 1,
    };
  }
  return null;
}

export function getStudentBenchSeat(
  student: any,
  seatsPerBench = 6
): { bench: number; seat: number } | null {
  if (
    typeof student?.hall_bench_no === "number" &&
    student.hall_bench_no > 0 &&
    typeof student?.hall_seat_pos === "number" &&
    student.hall_seat_pos > 0
  ) {
    return { bench: student.hall_bench_no, seat: student.hall_seat_pos };
  }
  return parseHallSeatNo(student?.hall_seat_no, seatsPerBench);
}

export function loadLocalHallLayouts(): Record<string, Partial<HallLayoutConfig>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_LAYOUT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalHallLayout(hallId: string, cfg: HallLayoutConfig) {
  if (typeof window === "undefined" || !hallId) return;
  try {
    const all = loadLocalHallLayouts();
    all[hallId] = cfg;
    window.localStorage.setItem(LOCAL_LAYOUT_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
}

export function resolveHallLayout(
  hall: any,
  hallStudents: any[],
  defaultTeamsCount: number
): HallLayoutConfig {
  const local = loadLocalHallLayouts()[hall?.id] || {};
  const fallbackSpb = Math.max(2, defaultTeamsCount || 6);

  let maxBench = 0;
  let maxSeat = 0;
  for (const s of hallStudents) {
    const pos = getStudentBenchSeat(s, hall?.seats_per_bench || local.seatsPerBench || fallbackSpb);
    if (pos) {
      if (pos.bench > maxBench) maxBench = pos.bench;
      if (pos.seat > maxSeat) maxSeat = pos.seat;
    }
  }

  const seatsPerBench = Math.max(
    1,
    Number(hall?.seats_per_bench || local.seatsPerBench || Math.max(fallbackSpb, maxSeat))
  );

  const capBenches = hall?.capacity
    ? Math.max(1, Math.ceil(Number(hall.capacity) / seatsPerBench))
    : 5;

  const benchCount = Math.max(
    1,
    Number(hall?.bench_count || local.benchCount || Math.max(capBenches, maxBench)),
    maxBench
  );

  const benchesPerRow = Math.max(
    1,
    Math.min(4, Number(hall?.benches_per_row || local.benchesPerRow || 2))
  );

  const seatingRule: HallSeatingRule =
    hall?.seating_rule === "sequential" || local.seatingRule === "sequential"
      ? "sequential"
      : "one_per_team";

  return {
    benchCount,
    seatsPerBench,
    benchesPerRow,
    seatingRule,
  };
}

export type PlannedSeatAssignment = {
  studentId: string;
  hallId: string;
  benchNo: number;
  seatPos: number;
  seatLabel: string;
};

export function buildAutoHallSeatingPlan(params: {
  candidateStudents: any[];
  targetHalls: any[];
  allStudents: any[];
  teams: { id: string; code: string; name: string }[];
  layoutByHallId: Map<string, HallLayoutConfig>;
  rule: HallSeatingRule;
  distribution: "hall_by_hall" | "balance";
  keepExisting: boolean;
  allowSameTeamOverflow: boolean;
}): {
  assignments: PlannedSeatAssignment[];
  unplacedCount: number;
  sameTeamBenchConflicts: number;
} {
  const {
    candidateStudents,
    targetHalls,
    allStudents,
    teams,
    layoutByHallId,
    rule,
    distribution,
    keepExisting,
    allowSameTeamOverflow,
  } = params;

  type BenchBucket = {
    hallId: string;
    benchNo: number;
    seatsPerBench: number;
    usedSeats: Set<number>;
    teamsOnBench: Set<string>;
  };

  // Build occupied slots map if keeping existing seats
  const existingByHall = new Map<string, any[]>();
  if (keepExisting) {
    for (const s of allStudents) {
      if (!s.exam_hall_id) continue;
      const list = existingByHall.get(s.exam_hall_id) || [];
      list.push(s);
      existingByHall.set(s.exam_hall_id, list);
    }
  }

  // Create per-hall bench lists
  const benchesByHall: BenchBucket[][] = targetHalls.map((h) => {
    const layout = layoutByHallId.get(h.id) || {
      benchCount: 5,
      seatsPerBench: Math.max(2, teams.length || 6),
      benchesPerRow: 2,
      seatingRule: rule,
    };
    const occupied = existingByHall.get(h.id) || [];
    const benches: BenchBucket[] = [];
    for (let b = 1; b <= layout.benchCount; b++) {
      benches.push({
        hallId: h.id,
        benchNo: b,
        seatsPerBench: layout.seatsPerBench,
        usedSeats: new Set<number>(),
        teamsOnBench: new Set<string>(),
      });
    }
    for (const s of occupied) {
      const pos = getStudentBenchSeat(s, layout.seatsPerBench);
      if (pos && pos.bench >= 1 && pos.bench <= benches.length) {
        benches[pos.bench - 1].usedSeats.add(pos.seat);
        if (s.team_id) benches[pos.bench - 1].teamsOnBench.add(s.team_id);
      }
    }
    return benches;
  });

  // Order benches according to distribution strategy
  const orderedBenches: BenchBucket[] = [];
  if (distribution === "balance") {
    const maxB = Math.max(0, ...benchesByHall.map((arr) => arr.length));
    for (let idx = 0; idx < maxB; idx++) {
      for (const hallBenches of benchesByHall) {
        if (hallBenches[idx]) orderedBenches.push(hallBenches[idx]);
      }
    }
  } else {
    for (const hallBenches of benchesByHall) {
      orderedBenches.push(...hallBenches);
    }
  }

  const assignments: PlannedSeatAssignment[] = [];
  let sameTeamBenchConflicts = 0;

  if (rule === "sequential") {
    const sorted = [...candidateStudents].sort((a, b) =>
      (a.registration_no || a.full_name || "").localeCompare(
        b.registration_no || b.full_name || "",
        undefined,
        { numeric: true }
      )
    );
    let idx = 0;
    for (const bench of orderedBenches) {
      for (let seat = 1; seat <= bench.seatsPerBench && idx < sorted.length; seat++) {
        if (bench.usedSeats.has(seat)) continue;
        const st = sorted[idx++];
        if (st.team_id && bench.teamsOnBench.has(st.team_id)) {
          sameTeamBenchConflicts++;
        }
        if (st.team_id) bench.teamsOnBench.add(st.team_id);
        bench.usedSeats.add(seat);
        assignments.push({
          studentId: st.id,
          hallId: bench.hallId,
          benchNo: bench.benchNo,
          seatPos: seat,
          seatLabel: formatHallSeatLabel(bench.benchNo, seat),
        });
      }
    }
    return {
      assignments,
      unplacedCount: sorted.length - idx,
      sameTeamBenchConflicts,
    };
  }

  // Rule: "one_per_team" — 1 member from each team per bench
  const teamOrder = [...teams].sort((a, b) =>
    (a.code || a.name).localeCompare(b.code || b.name, undefined, { numeric: true })
  );
  const teamRank = new Map(teamOrder.map((t, i) => [t.id, i]));
  const queues = new Map<string, any[]>();

  const sortedCandidates = [...candidateStudents].sort((a, b) =>
    (a.registration_no || a.full_name || "").localeCompare(
      b.registration_no || b.full_name || "",
      undefined,
      { numeric: true }
    )
  );

  for (const st of sortedCandidates) {
    const key = st.team_id || "__unassigned_team__";
    const arr = queues.get(key) || [];
    arr.push(st);
    queues.set(key, arr);
  }

  const remainingTotal = () => {
    let sum = 0;
    queues.forEach((arr) => (sum += arr.length));
    return sum;
  };

  // Pass 1: Place strictly distinct teams on each bench (prioritizing larger remaining queues so teams finish evenly)
  for (const bench of orderedBenches) {
    if (remainingTotal() === 0) break;
    for (let seat = 1; seat <= bench.seatsPerBench; seat++) {
      if (bench.usedSeats.has(seat)) continue;

      const availableTeamKeys = Array.from(queues.entries())
        .filter(([k, q]) => q.length > 0 && k !== "__unassigned_team__" && !bench.teamsOnBench.has(k))
        .sort((a, b) => {
          if (b[1].length !== a[1].length) return b[1].length - a[1].length;
          return (teamRank.get(a[0]) ?? 999) - (teamRank.get(b[0]) ?? 999);
        });

      let chosenKey: string | null = availableTeamKeys[0]?.[0] || null;
      if (!chosenKey && (queues.get("__unassigned_team__")?.length || 0) > 0) {
        chosenKey = "__unassigned_team__";
      }

      if (!chosenKey) continue; // Wait for overflow pass or next bench

      const student = queues.get(chosenKey)!.shift()!;
      bench.usedSeats.add(seat);
      if (chosenKey !== "__unassigned_team__") {
        bench.teamsOnBench.add(chosenKey);
      }
      assignments.push({
        studentId: student.id,
        hallId: bench.hallId,
        benchNo: bench.benchNo,
        seatPos: seat,
        seatLabel: formatHallSeatLabel(bench.benchNo, seat),
      });
    }
  }

  // Pass 2: If any students remain (e.g. a team is larger than others or benches < max team size) and overflow is allowed
  if (allowSameTeamOverflow && remainingTotal() > 0) {
    for (const bench of orderedBenches) {
      if (remainingTotal() === 0) break;
      for (let seat = 1; seat <= bench.seatsPerBench; seat++) {
        if (bench.usedSeats.has(seat)) continue;
        const availableKeys = Array.from(queues.entries())
          .filter(([, q]) => q.length > 0)
          .sort((a, b) => b[1].length - a[1].length);
        if (!availableKeys.length) break;

        const chosenKey = availableKeys[0][0];
        const student = queues.get(chosenKey)!.shift()!;
        if (chosenKey !== "__unassigned_team__" && bench.teamsOnBench.has(chosenKey)) {
          sameTeamBenchConflicts++;
        }
        if (chosenKey !== "__unassigned_team__") {
          bench.teamsOnBench.add(chosenKey);
        }
        bench.usedSeats.add(seat);
        assignments.push({
          studentId: student.id,
          hallId: bench.hallId,
          benchNo: bench.benchNo,
          seatPos: seat,
          seatLabel: formatHallSeatLabel(bench.benchNo, seat),
        });
      }
    }
  }

  return {
    assignments,
    unplacedCount: remainingTotal(),
    sameTeamBenchConflicts,
  };
}
