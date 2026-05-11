import { AppShell } from "@/components/AppShell";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/local-db";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";

const ExportRoute = () => (
    <AppShell>
      <ExportPage />
    </AppShell>
  );
export default ExportRoute;

type Preset = "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month" | "custom";

function rangeFor(preset: Preset, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const startOfWeek = (d: Date) => {
    const day = d.getDay() || 7;
    const r = new Date(d);
    r.setDate(d.getDate() - (day - 1));
    return r;
  };
  switch (preset) {
    case "today":
      return { from: fmt(start), to: fmt(start) };
    case "yesterday": {
      const y = new Date(start);
      y.setDate(y.getDate() - 1);
      return { from: fmt(y), to: fmt(y) };
    }
    case "this_week": {
      const s = startOfWeek(start);
      return { from: fmt(s), to: fmt(start) };
    }
    case "last_week": {
      const s = startOfWeek(start);
      const lastEnd = new Date(s);
      lastEnd.setDate(lastEnd.getDate() - 1);
      const lastStart = startOfWeek(lastEnd);
      return { from: fmt(lastStart), to: fmt(lastEnd) };
    }
    case "this_month": {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: fmt(s), to: fmt(start) };
    }
    case "last_month": {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: fmt(s), to: fmt(e) };
    }
    case "custom":
      return { from: customFrom, to: customTo };
  }
}

type Staff = {
  id: string;
  name: string;
  number: string | null;
  department: string | null;
  designation: string | null;
};

function ExportPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [preset, setPreset] = useState<Preset>("this_month");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("__all");
  const [designation, setDesignation] = useState("__all");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from("staff")
      .select("id,name,number,department,designation")
      .then(({ data }) => setStaff((data ?? []) as Staff[]));
  }, []);

  const departments = useMemo(
    () => Array.from(new Set(staff.map((s) => s.department).filter(Boolean))) as string[],
    [staff],
  );
  const designations = useMemo(
    () => Array.from(new Set(staff.map((s) => s.designation).filter(Boolean))) as string[],
    [staff],
  );

  async function doExport() {
    setBusy(true);
    try {
      const r = rangeFor(preset, from, to);
      // Filter staff
      const filtered = staff.filter((s) => {
        if (name && !s.name.toLowerCase().includes(name.toLowerCase())) return false;
        if (department !== "__all" && s.department !== department) return false;
        if (designation !== "__all" && s.designation !== designation) return false;
        return true;
      });
      if (filtered.length === 0) {
        toast.error("No staff match filters");
        return;
      }
      const ids = filtered.map((s) => s.id);
      const { data: att, error } = await supabase
        .from("attendance")
        .select("staff_id,date,status,late_minutes,punches")
        .in("staff_id", ids)
        .gte("date", r.from)
        .lte("date", r.to);
      if (error) throw error;

      // Build summary sheet
      const summary = filtered.map((s) => {
        const recs = (att ?? []).filter((a) => a.staff_id === s.id);
        const counts = { present: 0, absent: 0, late: 0, leave: 0 };
        let totalLate = 0;
        const dates: Record<string, string[]> = { present: [], absent: [], late: [], leave: [] };
        for (const r of recs) {
          const st = r.status as keyof typeof counts;
          if (st in counts) {
            counts[st]++;
            dates[st].push(r.date);
          }
          totalLate += r.late_minutes ?? 0;
        }
        return {
          Name: s.name,
          Number: s.number ?? "",
          Department: s.department ?? "",
          Designation: s.designation ?? "",
          Present: counts.present,
          Absent: counts.absent,
          Late: counts.late,
          Leave: counts.leave,
          "Total Late (min)": totalLate,
          "Present Dates": dates.present.join(", "),
          "Late Dates": dates.late.join(", "),
          "Absent Dates": dates.absent.join(", "),
          "Leave Dates": dates.leave.join(", "),
        };
      });

      // Daily sheet
      const daily = (att ?? [])
        .map((r) => {
          const s = filtered.find((x) => x.id === r.staff_id)!;
          const punches = (r.punches as { type: string; time: string }[]) ?? [];
          let wMin = 0;
          for (let i = 0; i + 1 < punches.length; i += 2) {
            const a = punches[i], b = punches[i + 1];
            if (a?.type === "in" && b?.type === "out") {
              wMin += Math.max(0, Math.floor((new Date(b.time).getTime() - new Date(a.time).getTime()) / 60000));
            }
          }
          const hh = Math.floor(wMin / 60), mm = wMin % 60;
          return {
            Date: r.date,
            Name: s.name,
            Number: s.number ?? "",
            Department: s.department ?? "",
            Designation: s.designation ?? "",
            Status: r.status,
            "Late (min)": r.late_minutes ?? 0,
            "IN": punches[0]?.type === "in" ? new Date(punches[0].time).toLocaleTimeString() : "",
            "OUT": punches[1]?.type === "out" ? new Date(punches[1].time).toLocaleTimeString() : "",
            "Rest IN": punches[2]?.type === "in" ? new Date(punches[2].time).toLocaleTimeString() : "",
            "Rest OUT": punches[3]?.type === "out" ? new Date(punches[3].time).toLocaleTimeString() : "",
            "Working Hours": wMin ? `${hh}h ${mm}m` : "",
            "Working Minutes": wMin,
          };
        })
        .sort((a, b) => a.Date.localeCompare(b.Date) || a.Name.localeCompare(b.Name));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Summary");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(daily), "Daily");

      const filename = `attendance_${r.from}_to_${r.to}.xlsx`;
      XLSX.writeFile(wb, filename);
      toast.success("Exported " + filename);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Export Data</h1>
        <p className="text-muted-foreground mt-1">Download attendance as Excel with filters.</p>
      </div>
      <Card className="p-6 space-y-5">
        <div>
          <Label>Date range</Label>
          <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="this_week">This week</SelectItem>
              <SelectItem value="last_week">Last week</SelectItem>
              <SelectItem value="this_month">This month</SelectItem>
              <SelectItem value="last_month">Last month</SelectItem>
              <SelectItem value="custom">Custom</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>From</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label>To</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
        )}
        <div className="grid md:grid-cols-3 gap-3">
          <div>
            <Label>Name contains</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <Label>Department</Label>
            <Select value={department} onValueChange={setDepartment}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">All</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Designation</Label>
            <Select value={designation} onValueChange={setDesignation}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">All</SelectItem>
                {designations.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button onClick={doExport} disabled={busy} className="w-full md:w-auto">
          <Download className="h-4 w-4" /> {busy ? "Exporting…" : "Export Excel"}
        </Button>
      </Card>
    </div>
  );
}
