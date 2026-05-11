import { AppShell } from "@/components/AppShell";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/local-db";
import { getStoredHash, setAdminPassword, verifyPassword, lock } from "@/lib/admin-auth";
import { toast } from "sonner";
import { KeyRound, Settings as SettingsIcon } from "lucide-react";

const SettingsRoute = () => (
    <AppShell>
      <SettingsPage />
    </AppShell>
  );
export default SettingsRoute;

function SettingsPage() {
  const [hasPwd, setHasPwd] = useState<boolean | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const [cfg, setCfg] = useState({
    work_start_time: "09:00",
    late_threshold_minutes: 10,
    match_threshold: 0.5,
  });

  useEffect(() => {
    getStoredHash().then((h) => setHasPwd(!!h));
    supabase.from("settings").select("*").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) {
        setCfg({
          work_start_time: data.work_start_time?.slice(0, 5) ?? "09:00",
          late_threshold_minutes: data.late_threshold_minutes ?? 10,
          match_threshold: data.match_threshold ?? 0.5,
        });
      }
    });
  }, []);

  async function savePwd(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 4) return toast.error("Password must be 4+ chars");
    if (next !== confirm) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      if (hasPwd) {
        const ok = await verifyPassword(current);
        if (!ok) {
          toast.error("Current password incorrect");
          return;
        }
      }
      await setAdminPassword(next);
      lock();
      setCurrent("");
      setNext("");
      setConfirm("");
      setHasPwd(true);
      toast.success("Admin password updated");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCfg() {
    setBusy(true);
    const { error } = await supabase
      .from("settings")
      .update({
        work_start_time: cfg.work_start_time,
        late_threshold_minutes: cfg.late_threshold_minutes,
        match_threshold: cfg.match_threshold,
      })
      .eq("id", 1);
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Settings saved");
  }

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1">Admin password & attendance rules.</p>
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" />
          <h2 className="text-lg font-semibold">Admin password</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Required to edit/delete staff, manually mark attendance, and grant leaves.
          {hasPwd === false && " No password set yet — create one below."}
        </p>
        <form onSubmit={savePwd} className="space-y-3">
          {hasPwd && (
            <div>
              <Label>Current password</Label>
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
          )}
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <Label>New password</Label>
              <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} />
            </div>
            <div>
              <Label>Confirm</Label>
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            {hasPwd ? "Change password" : "Set password"}
          </Button>
        </form>
      </Card>

      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <SettingsIcon className="h-5 w-5" />
          <h2 className="text-lg font-semibold">Attendance rules</h2>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          <div>
            <Label>Default work start</Label>
            <Input
              type="time"
              value={cfg.work_start_time}
              onChange={(e) => setCfg({ ...cfg, work_start_time: e.target.value })}
            />
          </div>
          <div>
            <Label>Late threshold (min)</Label>
            <Input
              type="number"
              value={cfg.late_threshold_minutes}
              onChange={(e) => setCfg({ ...cfg, late_threshold_minutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label>Face match threshold</Label>
            <Input
              type="number"
              step="0.05"
              value={cfg.match_threshold}
              onChange={(e) => setCfg({ ...cfg, match_threshold: Number(e.target.value) })}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Per-staff shift overrides this default. Lower face threshold = stricter matching.
        </p>
        <Button onClick={saveCfg} disabled={busy} variant="outline">
          Save rules
        </Button>
      </Card>
    </div>
  );
}
