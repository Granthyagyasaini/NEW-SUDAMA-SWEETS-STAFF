import { AppShell } from "@/components/AppShell";
import { PasswordGate } from "@/components/PasswordGate";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/local-db";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

const ManualRoute = () => (
    <AppShell>
      <PasswordGate title="Manual marking & leaves">
        <ManualPage />
      </PasswordGate>
    </AppShell>
  );
export default ManualRoute;

type Staff = { id: string; name: string; rest_eligible: boolean };
type Leave = {
  id: string;
  staff_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  staff: { name: string } | null;
};

function ManualPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [leaves, setLeaves] = useState<Leave[]>([]);

  // Manual mark form
  const today = new Date().toISOString().slice(0, 10);
  const [mStaff, setMStaff] = useState("");
  const [mDate, setMDate] = useState(today);
  const [mStatus, setMStatus] = useState<"present" | "absent" | "late" | "leave">("present");
  const [mLate, setMLate] = useState(0);
  const [mIn1, setMIn1] = useState("");
  const [mOut1, setMOut1] = useState("");
  const [mIn2, setMIn2] = useState("");
  const [mOut2, setMOut2] = useState("");
  const [mNotes, setMNotes] = useState("");

  // Leave form
  const [lStaff, setLStaff] = useState("");
  const [lFrom, setLFrom] = useState(today);
  const [lTo, setLTo] = useState(today);
  const [lReason, setLReason] = useState("");

  async function load() {
    const [{ data: s }, { data: l }] = await Promise.all([
      supabase.from("staff").select("id,name,rest_eligible").order("name"),
      supabase
        .from("leaves")
        .select("id,staff_id,start_date,end_date,reason,staff:staff_id(name)")
        .order("start_date", { ascending: false })
        .limit(100),
    ]);
    setStaff((s ?? []) as Staff[]);
    setLeaves((l ?? []) as unknown as Leave[]);
  }
  useEffect(() => {
    load();
  }, []);

  function timeToIso(date: string, t: string): string | null {
    if (!t) return null;
    return new Date(`${date}T${t}:00`).toISOString();
  }

  async function saveMark() {
    if (!mStaff) return toast.error("Select staff");
    const punches: { type: "in" | "out"; time: string }[] = [];
    const slots: [string, "in" | "out"][] = [
      [mIn1, "in"],
      [mOut1, "out"],
      [mIn2, "in"],
      [mOut2, "out"],
    ];
    for (const [t, type] of slots) {
      const iso = timeToIso(mDate, t);
      if (iso) punches.push({ type, time: iso });
    }
    const payload = {
      staff_id: mStaff,
      date: mDate,
      status: mStatus,
      late_minutes: mLate,
      punches,
      notes: mNotes || null,
    };
    const { data: existing } = await supabase
      .from("attendance")
      .select("id")
      .eq("staff_id", mStaff)
      .eq("date", mDate)
      .maybeSingle();
    const { error } = existing
      ? await supabase.from("attendance").update(payload).eq("id", existing.id)
      : await supabase.from("attendance").insert(payload);
    if (error) toast.error(error.message);
    else {
      toast.success("Saved");
      setMNotes("");
      setMIn1("");
      setMOut1("");
      setMIn2("");
      setMOut2("");
    }
  }

  async function grantLeave() {
    if (!lStaff) return toast.error("Select staff");
    if (lTo < lFrom) return toast.error("End before start");
    const { error } = await supabase.from("leaves").insert({
      staff_id: lStaff,
      start_date: lFrom,
      end_date: lTo,
      reason: lReason || null,
    });
    if (error) return toast.error(error.message);
    toast.success("Leave granted");
    setLReason("");
    load();
  }

  async function removeLeave(id: string) {
    if (!confirm("Remove this leave?")) return;
    const { error } = await supabase.from("leaves").delete().eq("id", id);
    if (error) toast.error(error.message);
    else load();
  }

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Manual & Leaves</h1>
        <p className="text-muted-foreground mt-1">
          Manually mark attendance or grant leave (skips punching, not counted absent).
        </p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-semibold">Manual attendance mark</h2>
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <Label>Staff</Label>
              <Select value={mStaff} onValueChange={setMStaff}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose staff" />
                </SelectTrigger>
                <SelectContent>
                  {staff.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={mStatus} onValueChange={(v) => setMStatus(v as typeof mStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="present">Present</SelectItem>
                  <SelectItem value="absent">Absent</SelectItem>
                  <SelectItem value="late">Late</SelectItem>
                  <SelectItem value="leave">Leave</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Late minutes</Label>
              <Input type="number" value={mLate} onChange={(e) => setMLate(Number(e.target.value))} />
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <Label>IN 1</Label>
              <Input type="time" value={mIn1} onChange={(e) => setMIn1(e.target.value)} />
            </div>
            <div>
              <Label>OUT 1</Label>
              <Input type="time" value={mOut1} onChange={(e) => setMOut1(e.target.value)} />
            </div>
            <div>
              <Label>IN 2</Label>
              <Input type="time" value={mIn2} onChange={(e) => setMIn2(e.target.value)} />
            </div>
            <div>
              <Label>OUT 2</Label>
              <Input type="time" value={mOut2} onChange={(e) => setMOut2(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea rows={2} value={mNotes} onChange={(e) => setMNotes(e.target.value)} />
          </div>
          <Button onClick={saveMark}>Save attendance</Button>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-semibold">Grant leave</h2>
          <p className="text-xs text-muted-foreground">
            On leave days, person can't be punched in and won't be marked absent.
          </p>
          <div>
            <Label>Staff</Label>
            <Select value={lStaff} onValueChange={setLStaff}>
              <SelectTrigger>
                <SelectValue placeholder="Choose staff" />
              </SelectTrigger>
              <SelectContent>
                {staff.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>From</Label>
              <Input type="date" value={lFrom} onChange={(e) => setLFrom(e.target.value)} />
            </div>
            <div>
              <Label>To</Label>
              <Input type="date" value={lTo} onChange={(e) => setLTo(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Reason</Label>
            <Textarea rows={2} value={lReason} onChange={(e) => setLReason(e.target.value)} />
          </div>
          <Button onClick={grantLeave}>Grant leave</Button>
        </Card>
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="p-4 border-b border-border">
          <h2 className="font-semibold">Recent leaves</h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Staff</TableHead>
              <TableHead>From</TableHead>
              <TableHead>To</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leaves.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-10">
                  No leaves yet.
                </TableCell>
              </TableRow>
            )}
            {leaves.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-medium">{l.staff?.name ?? "—"}</TableCell>
                <TableCell>{l.start_date}</TableCell>
                <TableCell>{l.end_date}</TableCell>
                <TableCell>{l.reason ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => removeLeave(l.id)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="p-3">
          <Badge variant="outline">{leaves.length} records</Badge>
        </div>
      </Card>
    </div>
  );
}
