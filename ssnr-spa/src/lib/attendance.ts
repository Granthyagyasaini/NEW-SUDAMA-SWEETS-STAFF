import { supabase } from "@/lib/local-db";

export type Punch = { type: "in" | "out"; time: string };
export type AttendanceRow = {
  id: string;
  staff_id: string;
  date: string;
  punches: Punch[];
  status: string;
  late_minutes: number;
};

const DEBOUNCE_MS = 60_000;

export type PunchResult =
  | { ok: true; type: "in" | "out"; row: AttendanceRow; message: string }
  | { ok: false; reason: string };

export async function isOnLeave(staffId: string, dateStr: string): Promise<boolean> {
  const { data } = await supabase
    .from("leaves")
    .select("id")
    .eq("staff_id", staffId)
    .lte("start_date", dateStr)
    .gte("end_date", dateStr)
    .limit(1);
  return (data?.length ?? 0) > 0;
}

export function workingMinutes(punches: Punch[]): number {
  let total = 0;
  for (let i = 0; i + 1 < punches.length; i += 2) {
    const a = punches[i], b = punches[i + 1];
    if (a?.type === "in" && b?.type === "out") {
      total += Math.max(0, Math.floor((new Date(b.time).getTime() - new Date(a.time).getTime()) / 60000));
    }
  }
  return total;
}

export function formatHours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export async function recordPunch(
  staff: { id: string; name: string; rest_eligible: boolean; shift_start?: string | null },
  settings: { work_start_time: string; late_threshold_minutes: number },
  forcedType?: "in" | "out" | null,
): Promise<PunchResult> {
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10);
  const nowIso = today.toISOString();

  if (await isOnLeave(staff.id, dateStr)) {
    return { ok: false, reason: `${staff.name} is on approved leave today` };
  }

  const { data: existing } = await supabase
    .from("attendance")
    .select("*")
    .eq("staff_id", staff.id)
    .eq("date", dateStr)
    .maybeSingle();

  const maxPunches = staff.rest_eligible ? 4 : 2;
  const existingPunches: Punch[] = (existing?.punches as Punch[] | undefined) ?? [];

  if (existingPunches.length >= maxPunches) {
    return { ok: false, reason: `Max ${maxPunches} punches reached for today` };
  }

  const last = existingPunches[existingPunches.length - 1];
  if (last && Date.now() - new Date(last.time).getTime() < DEBOUNCE_MS) {
    return { ok: false, reason: "Just punched, please wait a minute" };
  }

  const autoType: "in" | "out" = existingPunches.length % 2 === 0 ? "in" : "out";
  const nextType: "in" | "out" = forcedType ?? autoType;
  if (forcedType && forcedType !== autoType) {
    return {
      ok: false,
      reason:
        forcedType === "in"
          ? `${staff.name} already punched IN — cannot force IN now`
          : `${staff.name} hasn't punched IN yet — cannot force OUT now`,
    };
  }
  const newPunches = [...existingPunches, { type: nextType, time: nowIso }];

  let status = existing?.status ?? "present";
  let lateMinutes = existing?.late_minutes ?? 0;
  if (nextType === "in" && existingPunches.length === 0) {
    // Prefer per-staff shift start, fall back to global settings
    const shiftStart = staff.shift_start ?? settings.work_start_time;
    const [h, m] = shiftStart.split(":").map(Number);
    const startMs = new Date(today);
    startMs.setHours(h, m, 0, 0);
    const diffMin = Math.floor((today.getTime() - startMs.getTime()) / 60000);
    if (diffMin > settings.late_threshold_minutes) {
      status = "late";
      lateMinutes = diffMin;
    } else {
      status = "present";
      lateMinutes = 0;
    }
  }

  if (existing) {
    const { data, error } = await supabase
      .from("attendance")
      .update({ punches: newPunches, status, late_minutes: lateMinutes })
      .eq("id", existing.id)
      .select()
      .single();
    if (error) return { ok: false, reason: error.message };
    return {
      ok: true,
      type: nextType,
      row: data as unknown as AttendanceRow,
      message: `${staff.name} marked ${nextType.toUpperCase()}`,
    };
  } else {
    const { data, error } = await supabase
      .from("attendance")
      .insert({
        staff_id: staff.id,
        date: dateStr,
        punches: newPunches,
        status,
        late_minutes: lateMinutes,
      })
      .select()
      .single();
    if (error) return { ok: false, reason: error.message };
    return {
      ok: true,
      type: nextType,
      row: data as unknown as AttendanceRow,
      message: `${staff.name} marked ${nextType.toUpperCase()}`,
    };
  }
}
