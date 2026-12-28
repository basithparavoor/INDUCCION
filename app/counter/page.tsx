"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  recordMatchesCamp,
  studentMatchesWing,
  userBelongsToWing,
} from "@/lib/campWing";
import { campOpsWrite } from "@/lib/campWrite";
import { FeeReceiptModal } from "@/components/FeeReceipt";
import { IdCardsModal } from "@/components/StudentIdCard";
import { ExamMarksModal } from "@/components/ExamMarksModal";
import { QrCameraScannerModal, type QrScanStatusMessage } from "@/components/QrCameraScanner";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { announceScanResult, unlockScanAudio } from "@/lib/scan-audio";
import {
  QrCode,
  Camera,
  Volume2,
  VolumeX,
  Zap,
  Search,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Receipt,
  Settings2,
  Plus,
  Trash2,
  X,
  IdCard,
  IndianRupee,
  RefreshCw,
  Shield,
  UserPlus,
  GraduationCap,
  UsersRound,
  Building,
} from "lucide-react";

type CounterDeskRow = {
  id?: string;
  counter_code: string;
  counter_name: string;
  account_user_id: string | null;
  staff_1_name: string | null;
  staff_2_name: string | null;
  venue: string | null;
  notes?: string | null;
};

type ExtraFieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "date";
  required: boolean;
  options?: string[];
};

function calcAge(dob: string | null | undefined): string {
  if (!dob) return "";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? String(age) : "";
}

function slugFieldKey(label: string) {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export default function ArrivalFeeCounterPage() {
  const {
    profile,
    session,
    can,
    activeWing,
    activeCampId,
    boysCampId,
    campAccess,
    roleTemplates,
  } = useAuth();
  const isAdmin =
    profile?.role === "super_admin" ||
    profile?.role === "girls_sub_admin" ||
    profile?.role === "camp_director" ||
    profile?.role === "camp_coordinator" ||
    Boolean(campAccess.isSubAdmin) ||
    Boolean(campAccess.isCampusPrincipal);
  const isCounterRole = isAdmin || profile?.role === "registration";
  const hasCounterAccess = can("counter", "view") || isCounterRole;
  const canEditCounter = can("counter", "edit") || can("counter", "create") || isCounterRole;

  const [students, setStudents] = useState<any[]>([]);
  const [otherWingRegistry, setOtherWingRegistry] = useState<any[]>([]);
  const [teams, setTeams] = useState<
    { id: string; code: string; name: string; max_capacity?: number | null; display_order?: number | null }[]
  >([]);
  const [dorms, setDorms] = useState<{ id: string; room_name: string }[]>([]);
  const [divisionsTable, setDivisionsTable] = useState<string[]>([]);
  const [divisionZonesList, setDivisionZonesList] = useState<
    { division: string; zone_name: string }[]
  >([]);
  const [profileGeoList, setProfileGeoList] = useState<{ division: string; zone: string }[]>([]);
  const [counterDesks, setCounterDesks] = useState<CounterDeskRow[]>([]);
  const [counterUsers, setCounterUsers] = useState<{ id: string; full_name: string; email: string | null; role: string }[]>([]);
  const [desksOpen, setDesksOpen] = useState(false);
  const [editDesks, setEditDesks] = useState<CounterDeskRow[]>([]);
  const [savingDesks, setSavingDesks] = useState(false);
  const [campFeeAmount, setCampFeeAmount] = useState<number>(0);
  const [campFeeRequired, setCampFeeRequired] = useState<boolean>(false);
  const [extraFields, setExtraFields] = useState<ExtraFieldDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Scanner & Filters
  const [qrInput, setQrInput] = useState("");
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [scanAudioVoice, setScanAudioVoice] = useState(true);
  const [fastAutoCheckIn, setFastAutoCheckIn] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [camScanFeedback, setCamScanFeedback] = useState<QrScanStatusMessage>(null);
  const [search, setSearch] = useState("");
  const [arrivalFilter, setArrivalFilter] = useState<"all" | "arrived" | "not_arrived">("all");
  const [feeFilter, setFeeFilter] = useState<"all" | "paid" | "unpaid">("all");
  const [examFilter, setExamFilter] = useState<string>("all");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");

  // Check-In / Edit / Spot Registration Modal State
  const [modalMode, setModalMode] = useState<"checkin" | "register" | null>(null);
  const [activeStudent, setActiveStudent] = useState<any | null>(null);
  const [fExamRequired, setFExamRequired] = useState(true);
  const [fName, setFName] = useState("");
  const [fDob, setFDob] = useState("");
  const [fGender, setFGender] = useState("");
  const [fGrade, setFGrade] = useState("");
  const [fInstitution, setFInstitution] = useState("");
  const [fParentName, setFParentName] = useState("");
  const [fParentPhone, setFParentPhone] = useState("");
  const [fEmergencyPhone, setFEmergencyPhone] = useState("");
  const [fDivision, setFDivision] = useState("");
  const [fZone, setFZone] = useState("");
  const [fTeamId, setFTeamId] = useState("");
  const [fArrivalData, setFArrivalData] = useState<Record<string, string>>({});
  const [fMarkArrived, setFMarkArrived] = useState(true);
  const [fFeePaid, setFFeePaid] = useState(false);
  const [fFeeAmount, setFFeeAmount] = useState<string>("0");
  const [fPaymentMode, setFPaymentMode] = useState("Cash");
  const [savingCheckin, setSavingCheckin] = useState(false);
  const submitLockRef = useRef(false);
  const [modalErr, setModalErr] = useState<string | null>(null);

  // Admin Counter Settings Modal
  const [configOpen, setConfigOpen] = useState(false);
  const [cfgFeeAmount, setCfgFeeAmount] = useState("0");
  const [cfgFeeRequired, setCfgFeeRequired] = useState(false);
  const [cfgFields, setCfgFields] = useState<ExtraFieldDef[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState<ExtraFieldDef["type"]>("text");
  const [newOptions, setNewOptions] = useState("");
  const [newRequired, setNewRequired] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Modals for Receipt, ID Card & Entrance Exams
  const [receiptStudent, setReceiptStudent] = useState<any | null>(null);
  const [idCardStudent, setIdCardStudent] = useState<any | null>(null);
  const [examModalOpen, setExamModalOpen] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const token =
      session?.access_token ||
      (await supabase.auth.getSession()).data.session?.access_token ||
      null;
    const [
      { data: st },
      { data: tm },
      { data: dm },
      { data: camp },
      { data: cu },
      { data: divs },
      { data: dz },
      cdJson,
    ] = await Promise.all([
      supabase
        .from("students")
        .select("*")
        .eq("archived", false)
        .order("full_name"),
      supabase.from("teams").select("*").order("code"),
      supabase.from("dormitories").select("id,room_name,camp_id").order("display_order"),
      supabase
        .from("camps")
        .select("camp_fee_amount,camp_fee_required,arrival_extra_fields")
        .eq("id", activeCampId || boysCampId || "")
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id,full_name,email,role,division,zone,permissions")
        .eq("active", true)
        .order("full_name"),
      supabase.from("divisions").select("name").order("name"),
      supabase.from("division_zones").select("division,zone_name").order("zone_name"),
      token
        ? fetch(`/api/counter-desks?wing=${activeWing}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const allActive = (st as any[]) || [];
    setStudents(
      allActive.filter((s) => studentMatchesWing(s, activeWing, activeCampId))
    );
    setOtherWingRegistry(
      allActive.filter((s) => !studentMatchesWing(s, activeWing, activeCampId))
    );
    const sortedTeams = ((tm as any[]) || [])
      .filter((t) => recordMatchesCamp(t, activeCampId, boysCampId))
      .sort((a, b) => {
        const oa = Number(a.display_order ?? 999);
        const ob = Number(b.display_order ?? 999);
        if (oa !== ob) return oa - ob;
        return String(a.code || "").localeCompare(String(b.code || ""), undefined, {
          numeric: true,
        });
      });
    setTeams(sortedTeams);
    setDorms(
      ((dm as any[]) || []).filter((d) => recordMatchesCamp(d, activeCampId, boysCampId))
    );
    setDivisionsTable(
      ((divs as any[]) || []).map((d) => String(d.name || "").trim()).filter(Boolean)
    );
    setDivisionZonesList(
      ((dz as any[]) || []).map((z) => ({
        division: String(z.division || "").trim(),
        zone_name: String(z.zone_name || "").trim(),
      }))
    );
    setProfileGeoList(
      ((cu as any[]) || [])
        .filter((p) => p.division || p.zone)
        .map((p) => ({
          division: String(p.division || "").trim(),
          zone: String(p.zone || "").trim(),
        }))
    );
    const loadedDesks: CounterDeskRow[] = Array.isArray(cdJson?.desks) ? cdJson.desks : [];
    if (loadedDesks.length > 0) {
      setCounterDesks(loadedDesks);
    } else {
      setCounterDesks([
        {
          counter_code: "C01",
          counter_name: "Counter 1",
          account_user_id: null,
          staff_1_name: "",
          staff_2_name: "",
          venue: "MAIN GATE",
        },
        {
          counter_code: "C02",
          counter_name: "Counter 2",
          account_user_id: null,
          staff_1_name: "",
          staff_2_name: "",
          venue: "MAIN GATE",
        },
      ]);
    }
    setCounterUsers(
      ((cu as any[]) || []).filter(
        (u) =>
          u.role !== "divisional_head" &&
          u.role !== "sub_user" &&
          userBelongsToWing(u, activeWing, roleTemplates)
      )
    );
    if (camp) {
      setCampFeeAmount(Number(camp.camp_fee_amount || 0));
      setCampFeeRequired(Boolean(camp.camp_fee_required));
      setExtraFields(Array.isArray(camp.arrival_extra_fields) ? camp.arrival_extra_fields : []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (hasCounterAccess) loadData();
  }, [hasCounterAccess, activeWing, activeCampId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get("search") || params.get("scan");
    if (q) setSearch(q);
    const onCounterJump = (e: Event) => {
      const detail = (e as CustomEvent<{ search?: string }>).detail;
      if (detail?.search !== undefined) setSearch(detail.search);
    };
    window.addEventListener("induccion:counter-jump", onCounterJump);
    return () => window.removeEventListener("induccion:counter-jump", onCounterJump);
  }, []);

  const teamMap = useMemo(
    () => new Map(teams.map((t) => [t.id, `${t.code} — ${t.name}`])),
    [teams]
  );

  const dormMap = useMemo(
    () => new Map(dorms.map((d) => [d.id, d.room_name])),
    [dorms]
  );

  const counterUserMap = useMemo(
    () => new Map(counterUsers.map((u) => [u.id, u])),
    [counterUsers]
  );

  const teamMemberCounts = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s) => {
      if (s.team_id) map.set(s.team_id, (map.get(s.team_id) || 0) + 1);
    });
    return map;
  }, [students]);

  const ensureAutoTeamFallback = async (updatedStudent: any) => {
    if (!updatedStudent?.arrived) return updatedStudent;
    const needTeam = !updatedStudent.team_id;
    const needDorm = !updatedStudent.dorm_seat_no && dorms.length > 0;
    if (!needTeam && !needDorm) return updatedStudent;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) {
        const res = await fetch("/api/checkin/auto-assign", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ studentIds: [updatedStudent.id], wing: activeWing }),
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.students) && json.students[0]) {
            return json.students[0];
          }
        }
      }
    } catch {
      // Fallback below
    }
    if (!updatedStudent.team_id && teams.length) {
      const target = teams.find((t) => {
        const cap = Number.isFinite(Number(t.max_capacity)) ? Number(t.max_capacity) : 20;
        const cur = teamMemberCounts.get(t.id) || 0;
        return cur < cap;
      });
      if (target) {
        const { data, error } = await supabase
          .from("students")
          .update({ team_id: target.id })
          .eq("id", updatedStudent.id)
          .select("*")
          .single();
        if (!error && data) return data;
        return { ...updatedStudent, team_id: target.id };
      }
    }
    return updatedStudent;
  };

  const divisionOptions = useMemo(() => {
    const s = new Set<string>(divisionsTable);
    divisionZonesList.forEach((z) => {
      if (z.division) s.add(z.division);
    });
    profileGeoList.forEach((p) => {
      if (p.division) s.add(p.division);
    });
    students.forEach((st) => {
      if (st.division) s.add(st.division);
    });
    if (fDivision.trim()) s.add(fDivision.trim());
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [divisionsTable, divisionZonesList, profileGeoList, students, fDivision]);

  const zoneOptionsForModal = useMemo(() => {
    const s = new Set<string>();
    const divKey = fDivision.trim().toLowerCase();
    divisionZonesList.forEach((z) => {
      if (!z.zone_name) return;
      if (!divKey || z.division.toLowerCase() === divKey) s.add(z.zone_name);
    });
    profileGeoList.forEach((p) => {
      if (!p.zone) return;
      if (!divKey || p.division.toLowerCase() === divKey) s.add(p.zone);
    });
    students.forEach((st) => {
      if (!st.zone) return;
      if (!divKey || String(st.division || "").trim().toLowerCase() === divKey) {
        s.add(st.zone);
      }
    });
    if (fZone.trim()) s.add(fZone.trim());
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [divisionZonesList, profileGeoList, students, fDivision, fZone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      if (arrivalFilter === "arrived" && !st.arrived) return false;
      if (arrivalFilter === "not_arrived" && st.arrived) return false;
      if (feeFilter === "paid" && !st.fee_paid) return false;
      if (feeFilter === "unpaid" && st.fee_paid) return false;
      if (examFilter !== "all") {
        if (examFilter === "on_spot" && !st.registered_on_spot) return false;
        if (examFilter !== "on_spot" && (st.exam_status || "not_required") !== examFilter) {
          return false;
        }
      }
      if (divisionFilter !== "all" && (st.division || "") !== divisionFilter) return false;
      if (genderFilter !== "all" && (st.gender || "").toUpperCase() !== genderFilter) {
        return false;
      }
      if (!q) return true;
      return [
        st.full_name,
        st.registration_no,
        st.parent_phone,
        st.emergency_phone,
        st.division,
        st.zone,
        st.fee_receipt_no,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students, arrivalFilter, feeFilter, examFilter, divisionFilter, genderFilter, search]);

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    pagedItems: pagedStudents,
  } = usePagination(filtered, 10);

  const openSpotRegister = () => {
    setActiveStudent(null);
    setModalMode("register");
    setModalErr(null);
    setFName("");
    setFDob("");
    setFGender(activeWing === "girls" ? "FEMALE" : "MALE");
    setFGrade("");
    setFInstitution("");
    setFParentName("");
    setFParentPhone("");
    setFEmergencyPhone("");
    setFDivision("");
    setFZone("");
    setFTeamId("");
    const blankExtra: Record<string, string> = {};
    extraFields.forEach((f) => {
      blankExtra[f.key] = "";
    });
    setFArrivalData(blankExtra);
    setFExamRequired(true);
    setFMarkArrived(false);
    setFFeePaid(false);
    setFFeeAmount(String(campFeeAmount || 0));
    setFPaymentMode("Cash");
  };

  const openCheckInModal = (st: any) => {
    setActiveStudent(st);
    setModalMode("checkin");
    setModalErr(null);
    setFName(st.full_name || "");
    setFDob(st.dob || "");
    setFGender(st.gender || "");
    setFGrade(st.class_grade || "");
    setFInstitution(st.institution || "");
    setFParentName(st.parent_name || "");
    setFParentPhone(st.parent_phone || "");
    setFEmergencyPhone(st.emergency_phone || "");
    setFDivision(st.division || "");
    setFZone(st.zone || "");
    setFTeamId(st.team_id || "");

    const existingExtra: Record<string, string> = {};
    const rawExtra = st.arrival_data || {};
    extraFields.forEach((f) => {
      existingExtra[f.key] = rawExtra[f.key] !== undefined ? String(rawExtra[f.key]) : "";
    });
    setFArrivalData(existingExtra);

    setFMarkArrived(true);
    setFFeePaid(Boolean(st.fee_paid));
    setFFeeAmount(
      String(
        st.fee_paid && st.fee_amount !== null && st.fee_amount !== undefined
          ? st.fee_amount
          : campFeeAmount
      )
    );
    setFPaymentMode(st.fee_payment_mode || "Cash");
  };

  const processCounterQrCode = async (rawCode: string, fromCamera = false) => {
    const trimmed = rawCode.trim();
    const code = trimmed.toLowerCase();
    if (!code) return;
    const match = students.find(
      (st) =>
        st.registration_no?.toLowerCase() === code ||
        st.id?.toLowerCase() === code ||
        st.full_name?.toLowerCase() === code
    );
    if (!match) {
      const otherMatch = otherWingRegistry.find(
        (st) =>
          st.registration_no?.toLowerCase() === code ||
          st.id?.toLowerCase() === code ||
          st.full_name?.toLowerCase() === code
      );
      const otherLabel = activeWing === "girls" ? "Boys Camp" : "Girls Camp";
      const msg = otherMatch
        ? `${otherMatch.full_name} (${otherMatch.registration_no || ""}) belongs to ${otherLabel} and cannot be checked in here.`
        : `No student found for "${trimmed}". Use manual search below.`;
      setFeedback({ type: "err", text: msg });
      setCamScanFeedback({ type: "err", text: msg });
      announceScanResult({
        kind: "err",
        speech: otherMatch ? `${otherMatch.full_name}. Belongs to ${otherLabel}` : "Student not found",
        audioEnabled: scanAudioVoice,
        voiceEnabled: scanAudioVoice,
      });
      return;
    }

    const missingRequired = extraFields.some(
      (f) => f.required && !String(match.arrival_data?.[f.key] || "").trim()
    );
    const feeBlocked = campFeeRequired && campFeeAmount > 0 && !match.fee_paid && !isAdmin;

    if (fastAutoCheckIn && canEditCounter) {
      if (match.arrived) {
        const seatLabel = match.dorm_seat_no
          ? `${dormMap.get(match.dormitory_id) || "Dorm"} · ${match.dorm_seat_no}`
          : "";
        const msg = `${match.full_name} (${match.registration_no || ""}) already checked in${seatLabel ? ` · ${seatLabel}` : ""}.`;
        setFeedback({ type: "ok", text: msg });
        setCamScanFeedback({ type: "dup", studentName: match.full_name, text: msg });
        announceScanResult({
          kind: "dup",
          speech: `${match.full_name}. Already arrived`,
          audioEnabled: scanAudioVoice,
          voiceEnabled: scanAudioVoice,
        });
        setQrInput("");
        return;
      }

      if (!missingRequired && !feeBlocked) {
        if (submitLockRef.current) return;
        submitLockRef.current = true;
        try {
          const { data, error } = await supabase.rpc("process_counter_checkin", {
            p_student_id: match.id,
            p_student_updates: {},
            p_arrival_data: match.arrival_data || {},
            p_mark_arrived: true,
            p_fee_paid: Boolean(match.fee_paid),
            p_fee_amount: match.fee_amount ?? null,
            p_fee_payment_mode: match.fee_payment_mode ?? null,
          });
          if (error) {
            setFeedback({ type: "err", text: error.message });
            setCamScanFeedback({ type: "err", studentName: match.full_name, text: error.message });
            announceScanResult({
              kind: "err",
              speech: `${match.full_name}. Error`,
              audioEnabled: scanAudioVoice,
              voiceEnabled: scanAudioVoice,
            });
            return;
          }
          let updated = data || { ...match, arrived: true };
          updated = await ensureAutoTeamFallback(updated);
          setStudents((prev) => prev.map((x) => (x.id === match.id ? { ...x, ...updated } : x)));
          const dormRoom = updated.dormitory_id ? dormMap.get(updated.dormitory_id) || "" : "";
          const seatText = updated.dorm_seat_no ? ` · ${dormRoom ? `${dormRoom} ` : ""}(${updated.dorm_seat_no})` : "";
          const assignedTeamLabel = updated.team_id ? teamMap.get(updated.team_id) || "" : "";
          const teamText = assignedTeamLabel ? ` · Team: ${assignedTeamLabel}` : "";
          const okMsg = `${updated.full_name} marked Arrived${seatText}${teamText}.`;
          setFeedback({ type: "ok", text: okMsg });
          setCamScanFeedback({ type: "ok", studentName: updated.full_name, text: okMsg });
          announceScanResult({
            kind: "ok",
            speech: `${updated.full_name}. Arrived${updated.dorm_seat_no ? `, seat ${updated.dorm_seat_no}` : ""}${assignedTeamLabel ? `, ${assignedTeamLabel}` : ""}`,
            audioEnabled: scanAudioVoice,
            voiceEnabled: scanAudioVoice,
          });
          setQrInput("");
          return;
        } finally {
          submitLockRef.current = false;
        }
      }
    }

    // Standard mode (or needs fee/extra fields): announce student name & open check-in modal
    announceScanResult({
      kind: match.arrived ? "dup" : "ok",
      speech: match.arrived
        ? `${match.full_name}. Already arrived`
        : `${match.full_name}${missingRequired || feeBlocked ? ". Details required" : ""}`,
      audioEnabled: scanAudioVoice,
      voiceEnabled: scanAudioVoice,
    });
    setQrInput("");
    setFeedback(null);
    if (fromCamera) setCameraOpen(false);
    openCheckInModal(match);
  };

  const handleQrScan = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockScanAudio();
    await processCounterQrCode(qrInput, false);
    qrInputRef.current?.focus();
  };

  const submitCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || savingCheckin) return;
    if (!modalMode) return;
    if (modalMode === "checkin" && !activeStudent) return;
    setModalErr(null);

    const enforcedGender = activeWing === "girls" ? "FEMALE" : "MALE";
    if (String(fGender || "").trim().toUpperCase() !== enforcedGender && fMarkArrived) {
      setModalErr(
        `This counter only checks in ${activeWing === "girls" ? "Girls (FEMALE)" : "Boys (MALE)"} students.`
      );
      return;
    }

    if (modalMode === "register") {
      const nameNorm = fName.trim().toUpperCase();
      const phoneNorm = fParentPhone.replace(/\D/g, "");
      const emgNorm = fEmergencyPhone.replace(/\D/g, "");
      const duplicate = students.find((st) => {
        if (String(st.full_name || "").trim().toUpperCase() !== nameNorm) return false;
        const stPhone = String(st.parent_phone || "").replace(/\D/g, "");
        const stEmg = String(st.emergency_phone || "").replace(/\D/g, "");
        if (phoneNorm.length >= 6 && (stPhone === phoneNorm || stEmg === phoneNorm)) {
          return true;
        }
        if (emgNorm.length >= 6 && (stPhone === emgNorm || stEmg === emgNorm)) {
          return true;
        }
        if (fDob && st.dob && String(st.dob).slice(0, 10) === fDob) {
          return true;
        }
        return false;
      });
      if (duplicate) {
        setModalErr(
          `Duplicate prevented: ${duplicate.full_name} is already registered (${duplicate.registration_no || "existing record"}). Close this modal and use Check In on that row instead.`
        );
        return;
      }
    }

    if (fMarkArrived) {
      for (const f of extraFields) {
        if (f.required && !String(fArrivalData[f.key] || "").trim()) {
          setModalErr(`Please enter required field: ${f.label}`);
          return;
        }
      }
      if (campFeeRequired && campFeeAmount > 0 && !fFeePaid && !isAdmin) {
        setModalErr(
          `Camp registration fee (₹${campFeeAmount}) must be marked paid before submitting arrival.`
        );
        return;
      }
    }

    const studentUpdates = {
      full_name: fName.trim().toUpperCase(),
      dob: fDob || "",
      gender: modalMode === "register" ? enforcedGender : fGender ? fGender.toUpperCase() : enforcedGender,
      ...(activeCampId ? { camp_id: activeCampId } : {}),
      class_grade: fGrade ? fGrade.toUpperCase() : "",
      institution: fInstitution.trim().toUpperCase(),
      parent_name: fParentName.trim().toUpperCase(),
      parent_phone: fParentPhone.trim(),
      emergency_phone: fEmergencyPhone.trim(),
      division: fDivision.trim(),
      zone: fZone.trim(),
      ...(isAdmin ? { team_id: fTeamId || "" } : {}),
    };

    submitLockRef.current = true;
    setSavingCheckin(true);
    try {
      const { data, error } =
        modalMode === "register"
          ? await supabase.rpc("register_counter_student", {
              p_student: studentUpdates,
              p_arrival_data: fArrivalData,
              p_exam_required: fExamRequired,
              p_mark_arrived: fMarkArrived,
              p_fee_paid: fFeePaid,
              p_fee_amount: fFeePaid ? Number(fFeeAmount || campFeeAmount || 0) : null,
              p_fee_payment_mode: fFeePaid ? fPaymentMode : null,
            })
          : await supabase.rpc("process_counter_checkin", {
              p_student_id: activeStudent.id,
              p_student_updates: studentUpdates,
              p_arrival_data: fArrivalData,
              p_mark_arrived: fMarkArrived,
              p_fee_paid: fFeePaid,
              p_fee_amount: fFeePaid ? Number(fFeeAmount || campFeeAmount || 0) : null,
              p_fee_payment_mode: fFeePaid ? fPaymentMode : null,
            });

      if (error) {
        setModalErr(error.message);
        return;
      }

      let updated = data || {
        ...(activeStudent || {}),
        full_name: fName.trim(),
        arrived: fMarkArrived,
        fee_paid: fFeePaid,
        fee_amount: fFeePaid ? Number(fFeeAmount || campFeeAmount || 0) : null,
        fee_payment_mode: fPaymentMode,
      };
      if (
        modalMode === "register" &&
        activeCampId &&
        updated?.id &&
        updated.camp_id !== activeCampId
      ) {
        await supabase
          .from("students")
          .update({ camp_id: activeCampId })
          .eq("id", updated.id);
        updated = { ...updated, camp_id: activeCampId };
      }
      updated = await ensureAutoTeamFallback(updated);

      const dormSuffix = updated.dorm_seat_no
        ? ` · Dorm: ${dormMap.get(updated.dormitory_id) || "Assigned"} (${updated.dorm_seat_no})`
        : "";
      const teamSuffix = updated.team_id
        ? ` · Team: ${teamMap.get(updated.team_id) || "Assigned"}`
        : "";

      setFeedback({
        type: "ok",
        text:
          modalMode === "register"
            ? `Registered ${updated.full_name} (${updated.registration_no || "ID generated"})${
                fExamRequired ? " · Entrance Exam Pending" : ""
              }${dormSuffix}${teamSuffix}.`
            : `${updated.full_name} saved${updated.arrived ? " & marked Arrived" : ""}${dormSuffix}${teamSuffix}${
                updated.fee_paid ? ` · Fee Receipt ${updated.fee_receipt_no || ""}` : ""
              }.`,
      });
      setModalMode(null);
      setActiveStudent(null);
      await loadData();

      if (updated.fee_paid) {
        setReceiptStudent(updated);
      }
    } finally {
      submitLockRef.current = false;
      setSavingCheckin(false);
    }
  };

  const openDesksModal = () => {
    const base =
      counterDesks.length >= 2
        ? counterDesks.slice(0, 2)
        : [
            {
              counter_code: "C01",
              counter_name: "Counter 1",
              account_user_id: null,
              staff_1_name: "",
              staff_2_name: "",
              venue: "MAIN GATE",
            },
            {
              counter_code: "C02",
              counter_name: "Counter 2",
              account_user_id: null,
              staff_1_name: "",
              staff_2_name: "",
              venue: "MAIN GATE",
            },
          ];
    setEditDesks(base.map((d) => ({ ...d })));
    setDesksOpen(true);
  };

  const saveDesksSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDesks(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(`/api/counter-desks?wing=${activeWing}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ desks: editDesks, wing: activeWing }),
      });
      const json = await res.json();
      setSavingDesks(false);
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to save counters." });
        return;
      }
      setDesksOpen(false);
      setFeedback({
        type: "ok",
        text: "Updated the 2 Registration Counters (2 staffs per counter, 1 shared account each).",
      });
      await loadData();
    } catch (err: any) {
      setSavingDesks(false);
      setFeedback({ type: "err", text: err?.message || "Failed to save counters." });
    }
  };

  // Admin Counter Setup
  const openConfigModal = () => {
    setCfgFeeAmount(String(campFeeAmount || 0));
    setCfgFeeRequired(campFeeRequired);
    setCfgFields([...extraFields]);
    setNewLabel("");
    setNewType("text");
    setNewOptions("");
    setNewRequired(true);
    setConfigOpen(true);
  };

  const addConfigField = () => {
    const label = newLabel.trim();
    if (!label) return;
    const key = slugFieldKey(label) || `field_${Date.now()}`;
    if (cfgFields.some((f) => f.key === key)) return;
    const opts =
      newType === "select"
        ? newOptions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    setCfgFields((prev) => [
      ...prev,
      {
        key,
        label,
        type: newType,
        required: newRequired,
        options: opts,
      },
    ]);
    setNewLabel("");
    setNewOptions("");
  };

  const saveConfigSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const targetCampId = activeCampId || boysCampId;
    const campPayload = {
      camp_fee_amount: Number(cfgFeeAmount || 0),
      camp_fee_required: cfgFeeRequired,
      arrival_extra_fields: cfgFields,
    };
    let { error } = targetCampId
      ? await supabase.from("camps").update(campPayload).eq("id", targetCampId)
      : await supabase
          .from("camps")
          .update(campPayload)
          .eq("code", activeWing === "girls" ? "INDUCCION-2026-GIRLS" : "INDUCCION-2026");
    if (error && targetCampId) {
      const fb = await campOpsWrite({
        table: "camps",
        action: "update",
        id: targetCampId,
        payload: campPayload,
        wing: activeWing,
        token: session?.access_token,
      });
      error = fb.error as any;
    }
    setSavingConfig(false);
    if (error) {
      setFeedback({ type: "err", text: error.message });
    } else {
      setConfigOpen(false);
      setFeedback({
        type: "ok",
        text: "Updated camp fee amount and required arrival check-in fields.",
      });
      await loadData();
    }
  };

  if (!hasCounterAccess) {
    return (
      <div className="card p-10 text-center">
        <Shield size={28} className="mx-auto text-slate-400" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Restricted access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Only Registration Counter and Admin accounts can access Camp Arrival & Fee Check-In.
        </p>
      </div>
    );
  }

  const arrivedCount = students.filter((s) => s.arrived).length;
  const feePaidCount = students.filter((s) => s.fee_paid).length;
  const totalFeeCollected = students.reduce(
    (sum, s) => sum + (s.fee_paid ? Number(s.fee_amount || 0) : 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Registration Counter
          </div>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900">
            Arrival &amp; Fee Check-In Counter
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Scan QR or search students arriving at camp, collect required details &amp; camp fee (₹{campFeeAmount}), and issue receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isAdmin || profile?.role === "academic") && (
            <button
              type="button"
              onClick={() => setExamModalOpen(true)}
              className="btn-secondary"
            >
              <GraduationCap size={15} /> Entrance Exams
            </button>
          )}
          {isAdmin && (
            <>
              <button type="button" onClick={openDesksModal} className="btn-secondary">
                <Building size={15} /> 2 Counters Setup
              </button>
              <button type="button" onClick={openConfigModal} className="btn-secondary">
                <Settings2 size={15} /> Fee &amp; Required Fields
              </button>
            </>
          )}
          <button type="button" onClick={loadData} disabled={loading} className="btn-secondary">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canEditCounter && (
            <button type="button" onClick={openSpotRegister} className="btn">
              <UserPlus size={15} /> Register New Student
            </button>
          )}
        </div>
      </div>

      {/* 2 Counters Open Queue Banner */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <UsersRound size={16} className="text-forest" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              2 Registration Counters · Open Walk-In Queue
            </span>
          </div>
          <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest">
            Any student can meet either counter · Auto-assigns Team (max 20) &amp; Dorm on arrival
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {counterDesks.slice(0, 2).map((dk) => {
            const acc = dk.account_user_id ? counterUserMap.get(dk.account_user_id) : null;
            const isMine = Boolean(dk.account_user_id && dk.account_user_id === profile?.id);
            const staffs = [dk.staff_1_name, dk.staff_2_name].filter(Boolean).join(" & ");
            return (
              <div
                key={dk.counter_code}
                className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                  isMine
                    ? "border-emerald-300 bg-emerald-50/70"
                    : "border-[#e3eae6] bg-[#f8faf9]"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-forest px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {dk.counter_code}
                    </span>
                    <span className="font-bold text-slate-900">{dk.counter_name}</span>
                    {isMine && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Your Counter
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-slate-600">
                    Staffs (2): <strong className="text-slate-900">{staffs || "Not named yet"}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Shared Account: <strong>{acc ? `${acc.full_name} (${acc.email || ""})` : "Unassigned"}</strong>
                    {dk.venue ? ` · ${dk.venue}` : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Registered
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {students.length}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Arrived at Camp
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">
            {arrivedCount}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pending Arrival
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-700">
            {students.length - arrivedCount}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Fee Collected ({feePaidCount})
          </div>
          <div className="mt-1 text-2xl font-extrabold text-forest">
            ₹{totalFeeCollected.toLocaleString()}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={16} className="text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="text-red-600" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* QR Instant Check-In Bar */}
      <div className="card min-w-0 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest shrink-0">
              <QrCode size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Quick QR / Registration ID Check-In
              </h2>
              <p className="text-xs text-slate-500">
                Scan student pass QR or type ID (e.g. IND26-B0001 / IND26-G0001) to check in &amp; read student name aloud
              </p>
            </div>
          </div>

          <form onSubmit={handleQrScan} className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:flex-1 max-w-2xl">
            <input
              ref={qrInputRef}
              className="input w-full font-mono sm:min-w-0 sm:flex-1"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Scan QR or type IND26-B0001..."
            />
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap shrink-0">
              <button type="submit" className="btn flex-1 sm:flex-initial text-xs sm:text-sm whitespace-nowrap">
                {fastAutoCheckIn ? "Scan & Check In" : "Open Student"}
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockScanAudio();
                  setCamScanFeedback(null);
                  setCameraOpen(true);
                }}
                className="btn-secondary flex-1 sm:flex-initial text-xs sm:text-sm whitespace-nowrap"
                title="Open phone/webcam QR scanner"
              >
                <Camera size={15} /> Scan Camera
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockScanAudio();
                  setScanAudioVoice((v) => !v);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap ${
                  scanAudioVoice
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
                title="Toggle beep & read student name aloud"
              >
                {scanAudioVoice ? <Volume2 size={15} /> : <VolumeX size={15} />}
                <span>{scanAudioVoice ? "Voice ON" : "Muted"}</span>
              </button>
            </div>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf2ef] pt-2.5 text-xs">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={fastAutoCheckIn}
              onChange={(e) => {
                unlockScanAudio();
                setFastAutoCheckIn(e.target.checked);
              }}
              className="h-4 w-4 rounded accent-forest"
            />
            <Zap size={13} className="text-forest" />
            Fast Auto-Advance Check-In (mark Arrived immediately without modal when required fields &amp; fee are clear)
          </label>
          <span className="text-[11px] text-slate-400">
            Audio beep + spoken student name plays automatically on each scan
          </span>
        </div>
      </div>

      {/* Directory & Filters */}
      <div className="card overflow-hidden min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-4 py-3.5 sm:px-5">
          <div className="flex w-full sm:w-auto sm:flex-1 min-w-0 items-center gap-2">
            <Search size={15} className="text-slate-400 shrink-0" />
            <input
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              placeholder="Search student name, ID, mobile, division, receipt..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={arrivalFilter}
              onChange={(e) => setArrivalFilter(e.target.value as any)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Arrivals</option>
              <option value="not_arrived">Not Arrived</option>
              <option value="arrived">Arrived</option>
            </select>

            <select
              value={feeFilter}
              onChange={(e) => setFeeFilter(e.target.value as any)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Fee Statuses</option>
              <option value="unpaid">Fee Unpaid</option>
              <option value="paid">Fee Paid</option>
            </select>

            <select
              value={examFilter}
              onChange={(e) => setExamFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Exams</option>
              <option value="pending">Exam Pending</option>
              <option value="passed">Exam Passed</option>
              <option value="failed">Exam Failed</option>
              <option value="on_spot">On-Spot Added</option>
            </select>

            {divisionOptions.length > 0 && (
              <select
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All Divisions</option>
                {divisionOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="all">All Genders</option>
              {activeWing === "girls" ? (
                <option value="FEMALE">FEMALE</option>
              ) : (
                <option value="MALE">MALE</option>
              )}
            </select>

            {(search ||
              arrivalFilter !== "all" ||
              feeFilter !== "all" ||
              examFilter !== "all" ||
              divisionFilter !== "all" ||
              genderFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setArrivalFilter("all");
                  setFeeFilter("all");
                  setExamFilter("all");
                  setDivisionFilter("all");
                  setGenderFilter("all");
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <X size={12} /> Clear
              </button>
            )}

            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              {filtered.length} students
            </span>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef2ef]">
          {pagedStudents.map((st) => (
            <div key={st.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 break-words uppercase">
                    {st.full_name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {st.registration_no || "—"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        st.arrived
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {st.arrived ? "Arrived ✓" : "Pending"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        st.fee_paid
                          ? "bg-amber-50 text-amber-800"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {st.fee_paid ? `Paid ₹${st.fee_amount ?? 0}` : "Fee Unpaid"}
                    </span>
                    {st.exam_required && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          st.exam_status === "passed"
                            ? "bg-emerald-50 text-emerald-700"
                            : st.exam_status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        Exam: {st.exam_status || "pending"}
                        {st.exam_marks !== null && st.exam_marks !== undefined
                          ? ` (${st.exam_marks}/${st.exam_max_marks ?? "?"})`
                          : ""}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf9] p-3 text-xs">
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">
                    Division / Zone
                  </span>
                  <span className="font-medium text-slate-800">
                    {[st.division, st.zone].filter(Boolean).join(" · ") || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">
                    Parent Mobile
                  </span>
                  <span className="font-mono text-slate-800">
                    {st.parent_phone || st.emergency_phone || "—"}
                  </span>
                </div>
                {st.dorm_seat_no && (
                  <div className="col-span-2">
                    <span className="text-[10px] uppercase text-slate-400 block">
                      Dormitory &amp; Seat (View Only)
                    </span>
                    <span className="font-semibold text-forest">
                      {dormMap.get(st.dormitory_id) || "Assigned"} ·{" "}
                      <span className="font-mono">{st.dorm_seat_no}</span>
                    </span>
                  </div>
                )}
                {st.team_id && (
                  <div className="col-span-2">
                    <span className="text-[10px] uppercase text-slate-400 block">
                      Auto-Assigned Team
                    </span>
                    <span className="font-semibold text-forest">
                      {teamMap.get(st.team_id) || "Assigned"}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openCheckInModal(st)}
                  className="btn flex-1 py-2 text-xs"
                >
                  <UserCheck size={14} />
                  {st.arrived ? "Edit / Fee" : "Check In"}
                </button>
                {st.fee_paid && (
                  <button
                    type="button"
                    onClick={() => setReceiptStudent(st)}
                    className="btn-secondary py-2 text-xs"
                  >
                    <Receipt size={14} /> Receipt
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIdCardStudent(st)}
                  className="btn-secondary py-2 text-xs"
                >
                  <IdCard size={14} />
                </button>
              </div>
            </div>
          ))}
          {!filtered.length && (
            <div className="py-10 text-center text-sm text-slate-400">
              {loading ? "Loading students..." : "No matching students."}
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>ID</th>
                <th>Student Name</th>
                <th>Division / Zone</th>
                <th>Phone</th>
                <th>Arrival</th>
                <th>Fee Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedStudents.map((st) => (
                <tr key={st.id}>
                  <td>
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
                      {st.registration_no || "—"}
                    </span>
                  </td>
                  <td>
                    <div className="font-semibold text-slate-900 uppercase">{st.full_name}</div>
                    <div className="text-xs text-slate-400 uppercase">
                      {[st.gender, st.class_grade].filter(Boolean).join(" · ") || "Incomplete"}
                    </div>
                  </td>
                  <td className="text-xs text-slate-600 uppercase">
                    <div>{st.division || "—"}</div>
                    {st.zone && <div className="text-slate-400">{st.zone}</div>}
                  </td>
                  <td className="font-mono text-xs text-slate-600">
                    {st.parent_phone || st.emergency_phone || "—"}
                  </td>
                  <td>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        st.arrived
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-500"
                      }`}
                    >
                      {st.arrived ? "Arrived" : "Not Arrived"}
                    </span>
                    {st.exam_required && (
                      <div
                        className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          st.exam_status === "passed"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : st.exam_status === "failed"
                            ? "border-red-200 bg-red-50 text-red-700"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        Exam: {st.exam_status || "pending"}
                        {st.exam_marks !== null && st.exam_marks !== undefined
                          ? ` (${st.exam_marks}/${st.exam_max_marks ?? "?"})`
                          : ""}
                      </div>
                    )}
                    {st.dorm_seat_no && (
                      <div className="mt-1 text-[11px] font-semibold text-forest">
                        {dormMap.get(st.dormitory_id) || "Dorm"} ·{" "}
                        <span className="font-mono">{st.dorm_seat_no}</span>
                      </div>
                    )}
                    {st.team_id && (
                      <div className="mt-0.5 text-[11px] font-semibold text-teal-800">
                        Team: {teamMap.get(st.team_id) || "Assigned"}
                      </div>
                    )}
                  </td>
                  <td>
                    {st.fee_paid ? (
                      <div>
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Paid ₹{st.fee_amount ?? 0}
                        </span>
                        {st.fee_receipt_no && (
                          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                            {st.fee_receipt_no}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        Unpaid
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCheckInModal(st)}
                        className="rounded-xl bg-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-forest-light transition"
                      >
                        {st.arrived ? "Edit / Check-In" : "Check In"}
                      </button>
                      {st.fee_paid && (
                        <button
                          type="button"
                          title="View / Download Receipt"
                          onClick={() => setReceiptStudent(st)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#d6e2dc] bg-white px-2.5 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft"
                        >
                          <Receipt size={13} /> Receipt
                        </button>
                      )}
                      <button
                        type="button"
                        title="QR ID Card"
                        onClick={() => setIdCardStudent(st)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-mint-soft hover:text-forest"
                      >
                        <IdCard size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    {loading ? "Loading students..." : "No matching students found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={page}
          pageSize={pageSize}
          totalItems={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Counter Check-In, Edit Details, Spot Register & Fee Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitCheckIn}
            className="card w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  {modalMode === "register"
                    ? "On-Spot Camp Registration"
                    : activeStudent?.registration_no || "PENDING ID"}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modalMode === "register"
                    ? "Register New Student at Counter"
                    : `Counter Check-In: ${activeStudent?.full_name || ""}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalMode(null);
                  setActiveStudent(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
              {modalErr && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {modalErr}
                </div>
              )}

              {/* Editable Student Details */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  1. Student Details (Verify or Edit)
                </h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Student Full Name <span className="text-red-500">*</span>
                    <input
                      required
                      className="input mt-1 uppercase"
                      value={fName}
                      onChange={(e) => setFName(e.target.value.toUpperCase())}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Date of Birth {calcAge(fDob) ? `(Age: ${calcAge(fDob)})` : ""}
                    <input
                      type="date"
                      min="2006-01-01"
                      max={new Date().toISOString().slice(0, 10)}
                      className="input mt-1"
                      value={fDob}
                      onChange={(e) => setFDob(e.target.value)}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Gender
                    <select
                      className="input mt-1"
                      value={fGender}
                      onChange={(e) => setFGender(e.target.value)}
                    >
                      <option value="">Select…</option>
                      {activeWing === "girls" ? (
                        <option value="FEMALE">FEMALE (Girls Camp)</option>
                      ) : (
                        <option value="MALE">MALE (Boys Camp)</option>
                      )}
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    To Class / Grade
                    <select
                      className="input mt-1"
                      value={fGrade}
                      onChange={(e) => setFGrade(e.target.value)}
                    >
                      <option value="">Select…</option>
                      <option value="5TH">5TH</option>
                      <option value="6TH">6TH</option>
                      <option value="7TH">7TH</option>
                      <option value="8TH">8TH</option>
                      <option value="9TH">9TH</option>
                      <option value="OTHER CLASS">OTHER CLASS</option>
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Current Institution
                    <input
                      className="input mt-1 uppercase"
                      value={fInstitution}
                      onChange={(e) => setFInstitution(e.target.value.toUpperCase())}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Parent Name
                    <input
                      className="input mt-1 uppercase"
                      value={fParentName}
                      onChange={(e) => setFParentName(e.target.value.toUpperCase())}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Parent Mobile
                    <input
                      className="input mt-1"
                      value={fParentPhone}
                      onChange={(e) => setFParentPhone(e.target.value)}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Emergency Contact
                    <input
                      className="input mt-1"
                      value={fEmergencyPhone}
                      onChange={(e) => setFEmergencyPhone(e.target.value)}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Division (optional)
                    <select
                      className="input mt-1"
                      value={fDivision}
                      onChange={(e) => {
                        const nextDiv = e.target.value;
                        setFDivision(nextDiv);
                        if (nextDiv) {
                          const dKey = nextDiv.trim().toLowerCase();
                          const valid = new Set<string>();
                          divisionZonesList.forEach((z) => {
                            if (z.division.toLowerCase() === dKey && z.zone_name) {
                              valid.add(z.zone_name);
                            }
                          });
                          profileGeoList.forEach((p) => {
                            if (p.division.toLowerCase() === dKey && p.zone) {
                              valid.add(p.zone);
                            }
                          });
                          students.forEach((st) => {
                            if (
                              String(st.division || "").trim().toLowerCase() === dKey &&
                              st.zone
                            ) {
                              valid.add(st.zone);
                            }
                          });
                          if (fZone && !valid.has(fZone)) setFZone("");
                        }
                      }}
                    >
                      <option value="">Select Division (Optional)…</option>
                      {divisionOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Zone (optional)
                    <select
                      className="input mt-1"
                      value={fZone}
                      onChange={(e) => setFZone(e.target.value)}
                    >
                      <option value="">Select Zone (Optional)…</option>
                      {zoneOptionsForModal.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </label>

                  {isAdmin && teams.length > 0 && (
                    <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                      Assigned Team
                      <select
                        className="input mt-1"
                        value={fTeamId}
                        onChange={(e) => setFTeamId(e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} — {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              {/* Dynamic Required Arrival Data configured by Admin */}
              {extraFields.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      2. Required Arrival Information (Admin Fields)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Complete the details required at arrival before submitting
                    </p>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {extraFields.map((ef) => (
                      <label key={ef.key} className="block text-xs font-semibold text-slate-700">
                        {ef.label}{" "}
                        {ef.required && <span className="text-red-500">*</span>}
                        {ef.type === "select" ? (
                          <select
                            required={fMarkArrived && ef.required}
                            className="input mt-1"
                            value={fArrivalData[ef.key] || ""}
                            onChange={(e) =>
                              setFArrivalData((prev) => ({
                                ...prev,
                                [ef.key]: e.target.value,
                              }))
                            }
                          >
                            <option value="">Select…</option>
                            {(ef.options || []).map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={ef.type}
                            required={fMarkArrived && ef.required}
                            className="input mt-1"
                            value={fArrivalData[ef.key] || ""}
                            onChange={(e) =>
                              setFArrivalData((prev) => ({
                                ...prev,
                                [ef.key]: e.target.value,
                              }))
                            }
                          />
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Pre-Camp Entrance Exam Flag (for On-Spot Newly Registered Students) */}
              {modalMode === "register" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <label className="flex items-start gap-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fExamRequired}
                      onChange={(e) => setFExamRequired(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-forest"
                    />
                    <div>
                      <div>Student must write pre-camp Entrance Exam before admission</div>
                      <p className="mt-0.5 font-normal text-slate-500">
                        Admin / Academic staff can enter their Entrance Exam marks and pass/fail status from the Entrance Exams desk.
                      </p>
                    </div>
                  </label>
                </div>
              )}

              {/* Fee & Arrival Confirmation */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {extraFields.length > 0 ? "3." : "2."} Fee Settlement &amp; Arrival
                    </h3>
                    <p className="text-xs text-slate-500">
                      Admin Set Camp Fee: <strong>₹{campFeeAmount}</strong>
                      {campFeeRequired && campFeeAmount > 0
                        ? " (Required at arrival)"
                        : " (Optional / Configurable)"}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-forest cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fMarkArrived}
                      onChange={(e) => setFMarkArrived(e.target.checked)}
                      className="h-4 w-4 rounded accent-forest"
                    />
                    Mark Arrived at Camp
                  </label>
                </div>

                {/* Read-Only Dormitory & Team Auto-Allocation Display */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#d6e2dc] bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-700">Dormitory &amp; Seat:</span>{" "}
                      {activeStudent?.dorm_seat_no ? (
                        <span className="font-semibold text-forest">
                          {dormMap.get(activeStudent.dormitory_id) || "Assigned Dorm"} ·{" "}
                          <span className="font-mono">{activeStudent.dorm_seat_no}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Auto-assigned sequentially when marked Arrived
                        </span>
                      )}
                    </div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                      Auto
                    </span>
                  </div>

                  <div className="rounded-xl border border-[#d6e2dc] bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-700">Assigned Team:</span>{" "}
                      {activeStudent?.team_id ? (
                        <span className="font-semibold text-forest">
                          {teamMap.get(activeStudent.team_id) || "Assigned"}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Auto-assigned on arrival (fills 20 per team)
                        </span>
                      )}
                    </div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                      Auto (20)
                    </span>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 items-end">
                  <label className="inline-flex items-center gap-2 rounded-xl border border-[#d6e2dc] bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fFeePaid}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFFeePaid(checked);
                        if (checked && Number(fFeeAmount) === 0 && campFeeAmount > 0) {
                          setFFeeAmount(String(campFeeAmount));
                        }
                      }}
                      className="h-4 w-4 rounded accent-forest"
                    />
                    Mark Fee Paid
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Fee Amount (₹)
                    <input
                      type="number"
                      min={0}
                      disabled={!fFeePaid}
                      readOnly={!isAdmin}
                      className="input mt-1 font-mono"
                      value={fFeeAmount}
                      onChange={(e) => setFFeeAmount(e.target.value)}
                    />
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Payment Mode
                    <select
                      disabled={!fFeePaid}
                      className="input mt-1"
                      value={fPaymentMode}
                      onChange={(e) => setFPaymentMode(e.target.value)}
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI / QR">UPI / QR</option>
                      <option value="Card / Bank">Card / Bank</option>
                      <option value="Fee Waived">Fee Waived</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <span className="text-xs text-slate-500">
                {fFeePaid
                  ? "Receipt PDF will open automatically after saving."
                  : "Mark Fee Paid above to issue an official receipt."}
              </span>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setModalMode(null);
                    setActiveStudent(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingCheckin} className="btn">
                  <UserCheck size={15} />
                  {savingCheckin
                    ? "Saving..."
                    : modalMode === "register"
                    ? fMarkArrived
                      ? "Register & Confirm Arrival"
                      : "Register Student"
                    : fMarkArrived
                    ? "Confirm Arrival & Save"
                    : "Save Details"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Admin 2 Counters Setup Modal */}
      {desksOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveDesksSettings}
            className="card my-auto flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  2 Registration Counters Setup
                </h2>
                <p className="text-xs text-slate-500">
                  Each counter has 2 staffs sharing 1 login account. Any student can report at either counter.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDesksOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              {editDesks.map((dk, idx) => (
                <div
                  key={dk.counter_code}
                  className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-forest px-2 py-0.5 font-mono text-xs font-bold text-white">
                      {dk.counter_code}
                    </span>
                    <span className="text-[11px] font-semibold text-teal-800">
                      1 Shared Account · 2 Staffs
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Counter Name
                      <input
                        className="input mt-1"
                        value={dk.counter_name}
                        onChange={(e) =>
                          setEditDesks((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, counter_name: e.target.value } : row
                            )
                          )
                        }
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Venue / Location
                      <input
                        className="input mt-1"
                        value={dk.venue || ""}
                        onChange={(e) =>
                          setEditDesks((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, venue: e.target.value } : row
                            )
                          )
                        }
                        placeholder="MAIN GATE"
                      />
                    </label>
                  </div>

                  <label className="block text-xs font-semibold text-slate-700">
                    Shared Counter Account (1 Login for Both Staffs)
                    <select
                      className="input mt-1"
                      value={dk.account_user_id || ""}
                      onChange={(e) =>
                        setEditDesks((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, account_user_id: e.target.value || null } : row
                          )
                        )
                      }
                    >
                      <option value="">Select Counter Login Account...</option>
                      {counterUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} ({u.role === "registration" ? "Counter Staff" : u.role.replaceAll("_", " ")})
                          {u.email ? ` · ${u.email}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Staff 1 Name
                      <input
                        className="input mt-1"
                        value={dk.staff_1_name || ""}
                        onChange={(e) =>
                          setEditDesks((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, staff_1_name: e.target.value } : row
                            )
                          )
                        }
                        placeholder="First staff sitting at counter"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Staff 2 Name
                      <input
                        className="input mt-1"
                        value={dk.staff_2_name || ""}
                        onChange={(e) =>
                          setEditDesks((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, staff_2_name: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Second staff sharing account"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDesksOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingDesks} className="btn">
                {savingDesks ? "Saving..." : "Save 2 Counters"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Counter Setup Modal */}
      {configOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveConfigSettings}
            className="card w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Admin Counter Setup (Fee &amp; Required Fields)
                </h2>
                <p className="text-xs text-slate-500">
                  Set camp fee amount and custom required fields asked before submitting arrival
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <IndianRupee size={15} className="text-forest" /> Camp Registration Fee
                </h3>
                <div className="grid gap-4 sm:grid-cols-2 items-center">
                  <label className="block text-xs font-semibold text-slate-700">
                    Set Camp Fee Amount (₹)
                    <input
                      type="number"
                      min={0}
                      className="input mt-1 font-mono"
                      value={cfgFeeAmount}
                      onChange={(e) => setCfgFeeAmount(e.target.value)}
                    />
                  </label>
                  <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer pt-4">
                    <input
                      type="checkbox"
                      checked={cfgFeeRequired}
                      onChange={(e) => setCfgFeeRequired(e.target.checked)}
                      className="h-4 w-4 rounded accent-forest"
                    />
                    Require fee paid before Counter submits arrival
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Additional Required Data at Arrival ({cfgFields.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add fields like T-Shirt Size, Room No, ID Proof, Bus Route, etc.
                  </p>
                </div>

                <div className="rounded-xl border border-[#e3eae6] bg-[#f8faf9] p-4 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      className="input text-xs"
                      placeholder="Field label (e.g. T-Shirt Size)"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                    />
                    <select
                      className="input text-xs"
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as any)}
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="select">Dropdown Select</option>
                      <option value="date">Date</option>
                    </select>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer px-2">
                      <input
                        type="checkbox"
                        checked={newRequired}
                        onChange={(e) => setNewRequired(e.target.checked)}
                        className="h-4 w-4 rounded accent-forest"
                      />
                      Required
                    </label>
                  </div>
                  {newType === "select" && (
                    <input
                      className="input text-xs"
                      placeholder="Comma-separated options (e.g. S, M, L, XL)"
                      value={newOptions}
                      onChange={(e) => setNewOptions(e.target.value)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={addConfigField}
                    disabled={!newLabel.trim()}
                    className="btn-secondary text-xs"
                  >
                    <Plus size={14} /> Add Field
                  </button>
                </div>

                {cfgFields.length > 0 && (
                  <div className="divide-y divide-[#eef2ef] rounded-xl border border-[#e3eae6]">
                    {cfgFields.map((f) => (
                      <div
                        key={f.key}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-900">{f.label}</span>
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {f.type}
                          </span>
                          {f.required && (
                            <span className="ml-1.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              Required
                            </span>
                          )}
                          {f.options && f.options.length > 0 && (
                            <span className="ml-2 text-slate-400">
                              ({f.options.join(", ")})
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCfgFields((prev) => prev.filter((x) => x.key !== f.key))
                          }
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfigOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingConfig} className="btn">
                {savingConfig ? "Saving..." : "Save Counter Setup"}
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptStudent && (
        <FeeReceiptModal
          student={receiptStudent}
          receiverName={profile?.full_name}
          onClose={() => setReceiptStudent(null)}
        />
      )}

      {idCardStudent && (
        <IdCardsModal
          students={[idCardStudent]}
          teamMap={teamMap}
          title={`ID Card · ${idCardStudent.full_name}`}
          onClose={() => setIdCardStudent(null)}
        />
      )}

      {examModalOpen && (
        <ExamMarksModal
          onClose={() => setExamModalOpen(false)}
          onSaved={loadData}
        />
      )}

      {cameraOpen && (
        <QrCameraScannerModal
          title="Counter QR Check-In Scanner"
          subtitle={
            fastAutoCheckIn
              ? "Auto-Advance ON: marks eligible students Arrived automatically & speaks name."
              : "Scans ID card QR, announces student name aloud & opens Check-In details."
          }
          statusMessage={camScanFeedback}
          audioVoiceEnabled={scanAudioVoice}
          onToggleAudioVoice={setScanAudioVoice}
          autoAdvanceDefault={fastAutoCheckIn}
          onScan={async (code) => {
            await processCounterQrCode(code, true);
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
