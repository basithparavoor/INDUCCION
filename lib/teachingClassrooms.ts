export type TeachingClassroom = {
  id: string;
  code: string;
  name: string;
  venue: string | null;
  teacher_ids: string[];
  student_ids: string[];
};

export type TeachingClassroomsConfig = {
  classrooms: TeachingClassroom[];
  sessionModes: Record<string, "team" | "classroom">;
  periodClassroomMap: Record<string, string>;
  customPeriodStudentIds?: Record<string, string[]>;
  updated_at?: string;
};

export function createDefaultTeachingClassrooms(): TeachingClassroom[] {
  return [1, 2, 3, 4].map((n) => ({
    id: `cr-0${n}`,
    code: `CR0${n}`,
    name: `CLASSROOM ${n}`,
    venue: `CLASSROOM ${n}`,
    teacher_ids: [],
    student_ids: [],
  }));
}

export function createEmptyTeachingClassroomsConfig(): TeachingClassroomsConfig {
  return {
    classrooms: createDefaultTeachingClassrooms(),
    sessionModes: {},
    periodClassroomMap: {},
    customPeriodStudentIds: {},
  };
}

export function normalizeTeachingClassroomsConfig(raw: any): TeachingClassroomsConfig {
  const classrooms = Array.isArray(raw?.classrooms) && raw.classrooms.length > 0
    ? raw.classrooms.map((c: any, idx: number) => ({
        id: String(c?.id || `cr-${idx + 1}`),
        code: String(c?.code || `CR${String(idx + 1).padStart(2, "0")}`).trim().toUpperCase(),
        name: String(c?.name || `CLASSROOM ${idx + 1}`).trim().toUpperCase(),
        venue: c?.venue ? String(c.venue).trim().toUpperCase() : null,
        teacher_ids: Array.isArray(c?.teacher_ids) ? c.teacher_ids.filter(Boolean) : [],
        student_ids: Array.isArray(c?.student_ids) ? Array.from(new Set(c.student_ids.filter(Boolean))) : [],
      }))
    : createDefaultTeachingClassrooms();

  return {
    classrooms,
    sessionModes:
      raw?.sessionModes && typeof raw.sessionModes === "object" ? raw.sessionModes : {},
    periodClassroomMap:
      raw?.periodClassroomMap && typeof raw.periodClassroomMap === "object"
        ? raw.periodClassroomMap
        : {},
    customPeriodStudentIds:
      raw?.customPeriodStudentIds && typeof raw.customPeriodStudentIds === "object"
        ? raw.customPeriodStudentIds
        : {},
    updated_at: raw?.updated_at,
  };
}

/**
 * Splits candidates equally across target classrooms while mixing students across all teams
 * via round-robin interleaving (1 per team in turn) so classrooms have balanced counts & teams.
 */
export function buildEqualMixedClassroomSplit(params: {
  candidateStudents: any[];
  targetClassrooms: TeachingClassroom[];
  allClassrooms: TeachingClassroom[];
  teams: { id: string; code: string; name: string }[];
  mixAcrossTeams: boolean;
  keepExisting: boolean;
}): TeachingClassroom[] {
  const {
    candidateStudents,
    targetClassrooms,
    allClassrooms,
    teams,
    mixAcrossTeams,
    keepExisting,
  } = params;

  if (!targetClassrooms.length) return allClassrooms;

  const targetIdSet = new Set(targetClassrooms.map((c) => c.id));
  const assignedOutsideTargets = new Set<string>();
  const existingInTargets = new Set<string>();

  allClassrooms.forEach((c) => {
    if (!targetIdSet.has(c.id)) {
      (c.student_ids || []).forEach((sid) => assignedOutsideTargets.add(sid));
    } else if (keepExisting) {
      (c.student_ids || []).forEach((sid) => existingInTargets.add(sid));
    }
  });

  // Reset target classrooms if not keeping existing; otherwise preserve existing in targets
  const buckets = new Map<string, string[]>();
  allClassrooms.forEach((c) => {
    if (targetIdSet.has(c.id)) {
      buckets.set(c.id, keepExisting ? [...(c.student_ids || [])] : []);
    } else {
      buckets.set(c.id, [...(c.student_ids || [])]);
    }
  });

  const eligible = candidateStudents.filter((s) => {
    if (assignedOutsideTargets.has(s.id)) return false;
    if (keepExisting && existingInTargets.has(s.id)) return false;
    return true;
  });

  let orderedStudents: any[] = [];
  if (mixAcrossTeams) {
    const teamOrder = [...teams].sort((a, b) =>
      (a.code || a.name).localeCompare(b.code || b.name, undefined, { numeric: true })
    );
    const queues = new Map<string, any[]>();
    const sorted = [...eligible].sort((a, b) =>
      (a.registration_no || a.full_name || "").localeCompare(
        b.registration_no || b.full_name || "",
        undefined,
        { numeric: true }
      )
    );
    for (const s of sorted) {
      const k = s.team_id || "__none__";
      const arr = queues.get(k) || [];
      arr.push(s);
      queues.set(k, arr);
    }

    const keys = [
      ...teamOrder.map((t) => t.id).filter((id) => queues.has(id)),
      ...Array.from(queues.keys()).filter((k) => !teamOrder.some((t) => t.id === k)),
    ];

    let active = true;
    while (active) {
      active = false;
      for (const k of keys) {
        const q = queues.get(k);
        if (q && q.length > 0) {
          orderedStudents.push(q.shift()!);
          active = true;
        }
      }
    }
  } else {
    orderedStudents = [...eligible].sort((a, b) =>
      (a.registration_no || a.full_name || "").localeCompare(
        b.registration_no || b.full_name || "",
        undefined,
        { numeric: true }
      )
    );
  }

  // Always pick the target classroom with the fewest students (tie-break by order) for exact equal split
  const targetList = targetClassrooms.map((c) => c.id);
  for (const st of orderedStudents) {
    let bestId = targetList[0];
    let bestLen = (buckets.get(bestId) || []).length;
    for (let i = 1; i < targetList.length; i++) {
      const cid = targetList[i];
      const len = (buckets.get(cid) || []).length;
      if (len < bestLen) {
        bestLen = len;
        bestId = cid;
      }
    }
    buckets.get(bestId)!.push(st.id);
  }

  return allClassrooms.map((c) => ({
    ...c,
    student_ids: Array.from(new Set(buckets.get(c.id) || [])),
  }));
}

export function getPeriodCustomRosterIds(
  periodId: string | null | undefined,
  config: TeachingClassroomsConfig | null | undefined
): { classroom: TeachingClassroom | null; studentIds: string[] | null } {
  if (!periodId || !config) return { classroom: null, studentIds: null };
  const custom = config.customPeriodStudentIds?.[periodId];
  const cid = config.periodClassroomMap?.[periodId];
  const cls = cid ? config.classrooms.find((c) => c.id === cid) || null : null;
  if (Array.isArray(custom)) {
    return { classroom: cls, studentIds: custom };
  }
  if (cls) {
    return { classroom: cls, studentIds: cls.student_ids || [] };
  }
  return { classroom: null, studentIds: null };
}
