import { AppShell } from "@/components/AppShell";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/local-db";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Download } from "lucide-react";
import * as XLSX from "xlsx";
import { workingMinutes, formatHours, type Punch } from "@/lib/attendance";
import { toast } from "sonner";

const RecordsRoute = () => (
    <AppShell>
      <RecordsPage />
    </AppShell>
  );
export default RecordsRoute;

type Staff = {
  id: string; name: string; number: string | null;
  department: string | null; designation: string | null;
};
type AttRow = {
  id: string; staff_id: string; date: string; status: string;
  late_minutes: number; punches: Punch[];
};
type LeaveRow = { staff_id: string; start_date: string; end_date: string };

function statusBadge(status: string) {
  const map: Record<string, string> = {
    present: "bg-success text-success-foreground",
    late: "bg-warning text-warning-foreground",
    absent: "bg-destructive text-destructive-foreground",
    leave: "bg-muted text-muted-foreground",
  };
  return <Badge className={map[status] ?? ""}>{status}</Badge>;
}

function fmtTime(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function statusCell(status: string | undefined, isLeave: boolean) {
  if (isLeave) return { letter: "L", cls: "bg-muted text-muted-foreground" };
  if (!status) return { letter: "-", cls: "bg-card text-muted-foreground" };
  if (status === "present") return { letter: "P", cls: "bg-success/20 text-success" };
  if (status === "late") return { letter: "LT", cls: "bg-warning/30 text-warning-foreground" };
  if (status === "absent") return { letter: "A", cls: "bg-destructive/20 text-destructive" };
  if (status === "leave") return { letter: "L", cls: "bg-muted text-muted-foreground" };
  return { letter: "-", cls: "bg-card" };
}

function RecordsPage() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0-based
  const [dailyDate, setDailyDate] = useState(today.toISOString().slice(0, 10));
  const [staff, setStaff] = useState<Staff[]>([]);
  const [att, setAtt] = useState<AttRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);

  const monthStart = useMemo(() => new Date(year, month, 1).toISOString().slice(0, 10), [year, month]);
  const monthEnd = useMemo(() => new Date(year, month + 1, 0).toISOString().slice(0, 10), [year, month]);
  const daysInMonth = useMemo(() => new Date(year, month + 1, 0).getDate(), [year, month]);

  async function load() {
    const [{ data: s }, { data: a }, { data: l }] = await Promise.all([
      supabase.from("staff").select("id,name,number,department,designation").order("name"),
      supabase.from("attendance").select("id,staff_id,date,status,late_minutes,punches")
        .gte("date", monthStart).lte("date", monthEnd),
      supabase.from("leaves").select("staff_id,start_date,end_date")
        .lte("start_date", monthEnd).gte("end_date", monthStart),
    ]);
    setStaff((s ?? []) as Staff[]);
    setAtt((a ?? []) as unknown as AttRow[]);
    setLeaves((l ?? []) as LeaveRow[]);
  }
  useEffect(() => { load(); }, [monthStart, monthEnd]);

  // Build per-staff daily map
  const attMap = useMemo(() => {
    const m = new Map<string, AttRow>();
    for (const r of att) m.set(`${r.staff_id}_${r.date}`, r);
    return m;
  }, [att]);

  function isLeaveDay(staffId: string, dateStr: string) {
    return leaves.some((lv) => lv.staff_id === staffId && dateStr >= lv.start_date && dateStr <= lv.end_date);
  }

  // Daily detail rows for selected date
  const dailyRows = useMemo(() => {
    return staff.map((s) => {
      const r = att.find((a) => a.staff_id === s.id && a.date === dailyDate);
      const onLeave = isLeaveDay(s.id, dailyDate);
      const punches = r?.punches ?? [];
      const wMin = workingMinutes(punches);
      const status = onLeave ? "leave" : (r?.status ?? "absent");
      return {
        staff: s, row: r, punches, wMin, status,
        late: r?.late_minutes ?? 0,
      };
    });
  }, [staff, att, leaves, dailyDate]);

  function exportDaily() {
    const rows = dailyRows.map((d) => ({
      Date: dailyDate,
      Name: d.staff.name,
      Number: d.staff.number ?? "",
      Department: d.staff.department ?? "",
      Designation: d.staff.designation ?? "",
      "IN Time": fmtTime(d.punches[0]?.time),
      "OUT Time": fmtTime(d.punches[1]?.time),
      "Rest IN": fmtTime(d.punches[2]?.time),
      "Rest OUT": fmtTime(d.punches[3]?.time),
      "Working Hours": d.wMin ? formatHours(d.wMin) : "—",
      "Working Minutes": d.wMin,
      Status: d.status.toUpperCase(),
      "Late (min)": d.late || 0,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Daily");
    XLSX.writeFile(wb, `main_export_${dailyDate}.xlsx`);
    toast.success("Main export ready");
  }

  function exportMonthlyCalendar() {
    const header = ["Name", "Department", "Designation"];
    for (let d = 1; d <= daysInMonth; d++) header.push(String(d));
    header.push("Present", "Late", "Absent", "Leave", "Total Working Hours");
    const rows: any[][] = [header];
    for (const s of staff) {
      const row: any[] = [s.name, s.department ?? "", s.designation ?? ""];
      let p = 0, l = 0, a = 0, lv = 0, totalMin = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        const ds = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const r = attMap.get(`${s.id}_${ds}`);
        const onLeave = isLeaveDay(s.id, ds);
        const cell = statusCell(r?.status, onLeave);
        row.push(cell.letter);
        if (onLeave) lv++;
        else if (r?.status === "present") p++;
        else if (r?.status === "late") l++;
        else if (r?.status === "absent") a++;
        if (r) totalMin += workingMinutes(r.punches);
      }
      row.push(p, l, a, lv, formatHours(totalMin));
      rows.push(row);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), `Calendar_${year}_${month + 1}`);
    XLSX.writeFile(wb, `attendance_calendar_${year}_${String(month + 1).padStart(2, "0")}.xlsx`);
    toast.success("Calendar exported");
  }

  return (
    <div className="mx-auto max-w-[1400px] p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Attendance Records</h1>
        <p className="text-muted-foreground mt-1">Daily details, monthly calendar, and main export.</p>
      </div>

      <Tabs defaultValue="daily">
        <TabsList>
          <TabsTrigger value="daily">Daily Detail</TabsTrigger>
          <TabsTrigger value="calendar">Monthly Calendar</TabsTrigger>
        </TabsList>

        <TabsContent value="daily" className="space-y-4">
          <Card className="p-4 flex flex-wrap gap-4 items-end">
            <div>
              <Label>Date</Label>
              <Input type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} />
            </div>
            <Button onClick={exportDaily} className="ml-auto">
              <Download className="h-4 w-4" /> Main Export (this date)
            </Button>
          </Card>

          <Card className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>IN</TableHead>
                  <TableHead>OUT</TableHead>
                  <TableHead>Rest IN</TableHead>
                  <TableHead>Rest OUT</TableHead>
                  <TableHead>Working Hours</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Late (min)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dailyRows.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground py-10">No staff.</TableCell></TableRow>
                )}
                {dailyRows.map((d) => (
                  <TableRow key={d.staff.id}>
                    <TableCell className="font-medium">{d.staff.name}</TableCell>
                    <TableCell>{d.staff.department ?? "—"}</TableCell>
                    <TableCell>{d.staff.designation ?? "—"}</TableCell>
                    <TableCell>{fmtTime(d.punches[0]?.time)}</TableCell>
                    <TableCell>{fmtTime(d.punches[1]?.time)}</TableCell>
                    <TableCell>{fmtTime(d.punches[2]?.time)}</TableCell>
                    <TableCell>{fmtTime(d.punches[3]?.time)}</TableCell>
                    <TableCell>{d.wMin ? formatHours(d.wMin) : "—"}</TableCell>
                    <TableCell>{statusBadge(d.status)}</TableCell>
                    <TableCell>{d.late || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="calendar" className="space-y-4">
          <Card className="p-4 flex flex-wrap gap-4 items-end">
            <div>
              <Label>Month</Label>
              <Input type="number" min={1} max={12} value={month + 1}
                onChange={(e) => setMonth(Math.max(0, Math.min(11, +e.target.value - 1)))} className="w-24" />
            </div>
            <div>
              <Label>Year</Label>
              <Input type="number" value={year} onChange={(e) => setYear(+e.target.value)} className="w-28" />
            </div>
            <div className="text-xs text-muted-foreground ml-2">
              <span className="inline-block w-4 h-4 rounded bg-success/20 mr-1 align-middle" />P
              <span className="inline-block w-4 h-4 rounded bg-warning/30 ml-3 mr-1 align-middle" />LT
              <span className="inline-block w-4 h-4 rounded bg-destructive/20 ml-3 mr-1 align-middle" />A
              <span className="inline-block w-4 h-4 rounded bg-muted ml-3 mr-1 align-middle" />L
            </div>
            <Button onClick={exportMonthlyCalendar} className="ml-auto">
              <Download className="h-4 w-4" /> Export Calendar
            </Button>
          </Card>

          <Card className="p-0 overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-muted/40">
                <tr>
                  <th className="sticky left-0 bg-muted/60 text-left px-2 py-2 min-w-[160px]">Name</th>
                  {Array.from({ length: daysInMonth }, (_, i) => (
                    <th key={i} className="px-1 py-2 text-center w-7">{i + 1}</th>
                  ))}
                  <th className="px-2 py-2 text-center">Hours</th>
                </tr>
              </thead>
              <tbody>
                {staff.length === 0 && (
                  <tr><td colSpan={daysInMonth + 2} className="text-center text-muted-foreground py-10">No staff.</td></tr>
                )}
                {staff.map((s) => {
                  let totalMin = 0;
                  return (
                    <tr key={s.id} className="border-t border-border">
                      <td className="sticky left-0 bg-card px-2 py-1.5 font-medium whitespace-nowrap">
                        {s.name}
                        <div className="text-[10px] text-muted-foreground">{s.department ?? ""}</div>
                      </td>
                      {Array.from({ length: daysInMonth }, (_, i) => {
                        const d = i + 1;
                        const ds = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                        const r = attMap.get(`${s.id}_${ds}`);
                        const onLeave = isLeaveDay(s.id, ds);
                        const c = statusCell(r?.status, onLeave);
                        if (r) totalMin += workingMinutes(r.punches);
                        return (
                          <td key={i} className="p-0.5 text-center">
                            <div className={`rounded px-1 py-1 ${c.cls}`} title={`${ds} ${r?.status ?? (onLeave ? 'leave' : '-')}`}>
                              {c.letter}
                            </div>
                          </td>
                        );
                      })}
                      <td className="px-2 text-center font-medium">{formatHours(totalMin)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
