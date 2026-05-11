import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Lock, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import {
  isUnlocked,
  markUnlocked,
  verifyPassword,
  getStoredHash,
} from "@/lib/admin-auth";
import { toast } from "sonner";

export function PasswordGate({ children, title = "Protected area" }: { children: React.ReactNode; title?: string }) {
  const [ok, setOk] = useState(false);
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasPwd, setHasPwd] = useState<boolean | null>(null);

  useEffect(() => {
    setOk(isUnlocked());
    getStoredHash().then((h) => setHasPwd(!!h));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const valid = await verifyPassword(pwd);
    setBusy(false);
    if (valid) {
      markUnlocked();
      setOk(true);
      toast.success("Unlocked");
    } else {
      toast.error("Wrong password");
    }
  }

  if (ok) return <>{children}</>;

  if (hasPwd === false) {
    return (
      <div className="mx-auto max-w-md p-8">
        <Card className="p-6 space-y-4 text-center">
          <ShieldAlert className="h-10 w-10 text-warning mx-auto" />
          <h2 className="text-xl font-semibold">Set an admin password first</h2>
          <p className="text-sm text-muted-foreground">
            This area is locked. Go to Settings to create an admin password.
          </p>
          <Button asChild>
            <Link to="/settings">Open Settings</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md p-8">
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5" />
          <h2 className="text-lg font-semibold">{title}</h2>
        </div>
        <p className="text-sm text-muted-foreground">Enter the admin password to continue.</p>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label>Password</Label>
            <Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} autoFocus />
          </div>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Checking…" : "Unlock"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
