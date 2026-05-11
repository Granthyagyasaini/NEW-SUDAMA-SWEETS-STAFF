import { AppShell } from "@/components/AppShell";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/local-db";
import { loadFaceModels, detectFaceDescriptor } from "@/lib/face";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Camera, Loader2, ScanFace, Pencil, Upload, Download } from "lucide-react";
import { toast } from "sonner";
import { isUnlocked, markUnlocked, verifyPassword, getStoredHash } from "@/lib/admin-auth";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";

const StaffRoute = () => (
    <AppShell>
      <StaffPage />
    </AppShell>
  );
export default StaffRoute;

type Staff = {
  id: string;
  name: string;
  number: string | null;
  address: string | null;
  department: string | null;
  designation: string | null;
  rest_eligible: boolean;
  shift_start: string;
  shift_end: string;
};

async function ensureUnlocked(): Promise<boolean> {
  if (isUnlocked()) return true;
  const stored = await getStoredHash();
  if (!stored) {
    toast.error("Set an admin password in Settings first");
    return false;
  }
  const pwd = window.prompt("Enter admin password to continue:");
  if (!pwd) return false;
  const ok = await verifyPassword(pwd);
  if (!ok) {
    toast.error("Wrong password");
    return false;
  }
  markUnlocked();
  toast.success("Unlocked for 30 min");
  return true;
}

function StaffPage() {
  const [list, setList] = useState<Staff[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);

  async function load() {
    const { data, error } = await supabase
      .from("staff")
      .select("id,name,number,address,department,designation,rest_eligible,shift_start,shift_end")
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    else setList((data ?? []) as Staff[]);
  }
  useEffect(() => {
    load();
  }, []);

  async function remove(id: string) {
    if (!(await ensureUnlocked())) return;
    if (!confirm("Delete this staff member? Attendance history will also be removed.")) return;
    const { error } = await supabase.from("staff").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Removed");
      load();
    }
  }

  async function toggleRest(s: Staff, value: boolean) {
    if (!(await ensureUnlocked())) {
      load();
      return;
    }
    const { error } = await supabase.from("staff").update({ rest_eligible: value }).eq("id", s.id);
    if (error) toast.error(error.message);
    else load();
  }

  async function openAdd() {
    if (!(await ensureUnlocked())) return;
    setEditing(null);
    setOpen(true);
  }

  async function openEdit(s: Staff) {
    if (!(await ensureUnlocked())) return;
    setEditing(s);
    setOpen(true);
  }

  return (
    <div className="mx-auto max-w-7xl p-4 md:p-8 space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Staff</h1>
          <p className="text-muted-foreground mt-1">
            Enroll, edit, or remove staff. Modifications require admin password (
            <Link to="/settings" className="underline">set in Settings</Link>).
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={async () => {
            const rows = list.map((s) => ({
              Name: s.name, Number: s.number ?? "", Address: s.address ?? "",
              Department: s.department ?? "", Designation: s.designation ?? "",
              "Rest Eligible": s.rest_eligible ? "YES" : "NO",
              "Shift Start": s.shift_start?.slice(0, 5) ?? "",
              "Shift End": s.shift_end?.slice(0, 5) ?? "",
            }));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{
              Name: "", Number: "", Address: "", Department: "", Designation: "",
              "Rest Eligible": "NO", "Shift Start": "09:00", "Shift End": "18:00",
            }]), "Staff");
            XLSX.writeFile(wb, `staff_${new Date().toISOString().slice(0, 10)}.xlsx`);
            toast.success("Staff exported");
          }}>
            <Download className="h-4 w-4" /> Export
          </Button>
          <label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (!(await ensureUnlocked())) { e.target.value = ""; return; }
                try {
                  const buf = await file.arrayBuffer();
                  const wb = XLSX.read(buf);
                  const ws = wb.Sheets[wb.SheetNames[0]];
                  const rows = XLSX.utils.sheet_to_json<any>(ws);
                  if (!rows.length) { toast.error("Empty sheet"); return; }
                  const payload = rows.map((r) => ({
                    name: String(r.Name ?? r.name ?? "").trim(),
                    number: r.Number ?? r.number ?? null,
                    address: r.Address ?? r.address ?? null,
                    department: r.Department ?? r.department ?? null,
                    designation: r.Designation ?? r.designation ?? null,
                    rest_eligible: String(r["Rest Eligible"] ?? r.rest_eligible ?? "NO").toUpperCase().startsWith("Y"),
                    shift_start: (r["Shift Start"] ?? r.shift_start ?? "09:00") + "",
                    shift_end: (r["Shift End"] ?? r.shift_end ?? "18:00") + "",
                  })).filter((p) => p.name);
                  if (!payload.length) { toast.error("No valid rows (Name required)"); return; }
                  const { error } = await supabase.from("staff").insert(payload as any);
                  if (error) toast.error(error.message);
                  else { toast.success(`Imported ${payload.length} staff. Capture faces from Edit.`); load(); }
                } catch (err: any) {
                  toast.error("Import failed: " + err.message);
                } finally {
                  e.target.value = "";
                }
              }}
            />
            <Button asChild variant="outline"><span><Upload className="h-4 w-4" /> Import</span></Button>
          </label>
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" /> Add staff
          </Button>
        </div>
      </div>

      <Card className="p-0 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Number</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead>Shift</TableHead>
              <TableHead>Rest</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                  No staff yet. Add your first one to start.
                </TableCell>
              </TableRow>
            )}
            {list.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>{s.number ?? "—"}</TableCell>
                <TableCell>{s.department ?? "—"}</TableCell>
                <TableCell>{s.designation ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {s.shift_start?.slice(0, 5)} – {s.shift_end?.slice(0, 5)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Switch checked={s.rest_eligible} onCheckedChange={(v) => toggleRest(s, v)} />
                    {s.rest_eligible ? (
                      <Badge variant="secondary">4 punches</Badge>
                    ) : (
                      <Badge variant="outline">2 punches</Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(s)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => remove(s.id)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <StaffDialog
        open={open}
        editing={editing}
        onOpenChange={setOpen}
        onSaved={() => {
          setOpen(false);
          load();
        }}
      />
    </div>
  );
}

function StaffDialog({
  open,
  editing,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: Staff | null;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: "",
    number: "",
    address: "",
    department: "",
    designation: "",
    rest_eligible: false,
    shift_start: "09:00",
    shift_end: "18:00",
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [descriptor, setDescriptor] = useState<number[] | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    loadFaceModels().then(() => setModelsLoaded(true));
    if (editing) {
      setForm({
        name: editing.name,
        number: editing.number ?? "",
        address: editing.address ?? "",
        department: editing.department ?? "",
        designation: editing.designation ?? "",
        rest_eligible: editing.rest_eligible,
        shift_start: editing.shift_start?.slice(0, 5) ?? "09:00",
        shift_end: editing.shift_end?.slice(0, 5) ?? "18:00",
      });
    } else {
      setForm({
        name: "",
        number: "",
        address: "",
        department: "",
        designation: "",
        rest_eligible: false,
        shift_start: "09:00",
        shift_end: "18:00",
      });
    }
    setDescriptor(null);
  }, [open, editing]);

  useEffect(() => {
    if (!open) stopCam();
    return () => stopCam();
  }, [open]);

  async function startCam() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamOn(true);
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  function stopCam() {
    const v = videoRef.current;
    if (v?.srcObject) {
      (v.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    }
    setCamOn(false);
  }

  async function capture() {
    if (!videoRef.current) return;
    setCapturing(true);
    try {
      const det = await detectFaceDescriptor(videoRef.current);
      if (!det) {
        toast.error("No face detected. Please face the camera clearly.");
        return;
      }
      setDescriptor(Array.from(det.descriptor));
      toast.success("Face captured");
    } finally {
      setCapturing(false);
    }
  }

  async function save() {
    if (!form.name.trim()) return toast.error("Name required");
    if (!editing && !descriptor) return toast.error("Capture face first");
    setSaving(true);
    const basePayload = {
      name: form.name.trim(),
      number: form.number || null,
      address: form.address || null,
      department: form.department || null,
      designation: form.designation || null,
      rest_eligible: form.rest_eligible,
      shift_start: form.shift_start,
      shift_end: form.shift_end,
    };

    const { error } = editing
      ? await supabase
          .from("staff")
          .update(descriptor ? { ...basePayload, face_descriptor: descriptor } : basePayload)
          .eq("id", editing.id)
      : await supabase
          .from("staff")
          .insert({ ...basePayload, face_descriptor: descriptor! });
    setSaving(false);
    if (error) toast.error(error.message);
    else {
      toast.success(editing ? "Staff updated" : "Staff added");
      onSaved();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit staff" : "Add staff"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Number</Label>
              <Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
            </div>
            <div>
              <Label>Address</Label>
              <Textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Department</Label>
                <Input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
              </div>
              <div>
                <Label>Designation</Label>
                <Input
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Shift start</Label>
                <Input
                  type="time"
                  value={form.shift_start}
                  onChange={(e) => setForm({ ...form, shift_start: e.target.value })}
                />
              </div>
              <div>
                <Label>Shift end</Label>
                <Input
                  type="time"
                  value={form.shift_end}
                  onChange={(e) => setForm({ ...form, shift_end: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="font-medium text-sm">Rest eligible</p>
                <p className="text-xs text-muted-foreground">
                  Allow 4 punches (IN-OUT-IN-OUT). Otherwise only 2.
                </p>
              </div>
              <Switch
                checked={form.rest_eligible}
                onCheckedChange={(v) => setForm({ ...form, rest_eligible: v })}
              />
            </div>
          </div>

          <div className="space-y-3">
            <Label>Face capture {editing && "(re-capture optional)"}</Label>
            <div className="relative aspect-video bg-black rounded-md overflow-hidden">
              <video
                ref={videoRef}
                className="absolute inset-0 w-full h-full object-cover"
                muted
                playsInline
              />
              {descriptor && (
                <div className="absolute top-2 right-2">
                  <Badge className="bg-success text-success-foreground gap-1">
                    <ScanFace className="h-3 w-3" /> Face stored
                  </Badge>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              {!camOn ? (
                <Button type="button" variant="outline" onClick={startCam} disabled={!modelsLoaded}>
                  <Camera className="h-4 w-4" /> Start camera
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={stopCam}>
                  Stop
                </Button>
              )}
              <Button type="button" onClick={capture} disabled={!camOn || capturing}>
                {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanFace className="h-4 w-4" />}
                Capture face
              </Button>
            </div>
            {editing && !descriptor && (
              <p className="text-xs text-muted-foreground">
                Leave blank to keep existing face data.
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Save staff"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
