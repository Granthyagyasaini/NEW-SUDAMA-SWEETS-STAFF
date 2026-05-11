import { AppShell } from "@/components/AppShell";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/local-db";
import { loadFaceModels, detectFaceDescriptor, findBestMatch } from "@/lib/face";
import { recordPunch } from "@/lib/attendance";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Camera, CheckCircle2, XCircle, Loader2, LogIn, LogOut, Zap } from "lucide-react";
import { toast } from "sonner";

const IndexRoute = () => (
    <AppShell>
      <CameraPage />
    </AppShell>
  );
export default IndexRoute;

type Staff = {
  id: string;
  name: string;
  rest_eligible: boolean;
  face_descriptor: number[];
  department: string | null;
  designation: string | null;
  shift_start: string | null;
};

function CameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [settings, setSettings] = useState({
    work_start_time: "09:00",
    late_threshold_minutes: 10,
    match_threshold: 0.5,
  });
  const [lastEvent, setLastEvent] = useState<null | {
    name: string;
    type: "in" | "out";
    time: string;
    department: string | null;
  }>(null);
  const [mode, setMode] = useState<"auto" | "in" | "out">("auto");
  const recentRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    loadFaceModels()
      .then(() => setModelsLoaded(true))
      .catch((e) => toast.error("Failed to load face models: " + e.message));
    refreshData();
  }, []);

  async function refreshData() {
    const [{ data: s }, { data: cfg }] = await Promise.all([
      supabase.from("staff").select("id,name,rest_eligible,face_descriptor,department,designation,shift_start"),
      supabase.from("settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    setStaff((s ?? []) as unknown as Staff[]);
    if (cfg) {
      setSettings({
        work_start_time: cfg.work_start_time?.slice(0, 5) ?? "09:00",
        late_threshold_minutes: cfg.late_threshold_minutes ?? 10,
        match_threshold: cfg.match_threshold ?? 0.5,
      });
    }
  }

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setRunning(true);
    } catch (e: any) {
      toast.error("Cannot access camera: " + e.message);
    }
  }

  function stopCamera() {
    const v = videoRef.current;
    if (v?.srcObject) {
      (v.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    }
    setRunning(false);
  }

  // Detection loop
  useEffect(() => {
    if (!running || !modelsLoaded) return;
    let stop = false;
    let busy = false;

    const tick = async () => {
      if (stop) return;
      if (!busy && videoRef.current && videoRef.current.readyState === 4) {
        busy = true;
        try {
          const det = await detectFaceDescriptor(videoRef.current);
          if (det && staff.length > 0) {
            const match = findBestMatch(det.descriptor, staff, settings.match_threshold);
            if (match) {
              // ignore if same person was matched in the last 30s (UI-side dedupe)
              const last = recentRef.current.get(match.id) ?? 0;
              if (Date.now() - last > 30_000) {
                recentRef.current.set(match.id, Date.now());
                const target = staff.find((s) => s.id === match.id);
                if (target) {
                  const result = await recordPunch(target, settings, mode === "auto" ? null : mode);
                  if (result.ok) {
                    setLastEvent({
                      name: target.name,
                      type: result.type,
                      time: new Date().toLocaleTimeString(),
                      department: target.department,
                    });
                    toast.success(result.message, {
                      description: `Distance ${match.distance.toFixed(2)} • ${result.type.toUpperCase()}`,
                    });
                  } else {
                    toast.warning(`${target.name}: ${result.reason}`);
                  }
                }
              }
            }
          }
        } catch {
          /* ignore frame errors */
        } finally {
          busy = false;
        }
      }
      setTimeout(tick, 600);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [running, modelsLoaded, staff, settings, mode]);

  useEffect(() => () => stopCamera(), []);

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8 space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Live Recognition</h1>
          <p className="text-muted-foreground mt-1">
            Stand in front of the camera. The system marks IN/OUT automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={modelsLoaded ? "default" : "secondary"}>
            {modelsLoaded ? "Models ready" : "Loading models…"}
          </Badge>
          <Badge variant="outline">{staff.length} staff enrolled</Badge>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="overflow-hidden p-0">
          <div className="relative bg-black aspect-video">
            <video
              ref={videoRef}
              className="absolute inset-0 w-full h-full object-cover"
              muted
              playsInline
            />
            {!running && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 gap-3">
                <Camera className="h-12 w-12 opacity-60" />
                <p className="text-sm">Camera is off</p>
              </div>
            )}
            {running && !modelsLoaded && (
              <div className="absolute top-3 left-3">
                <Badge variant="secondary" className="gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Loading
                </Badge>
              </div>
            )}
          </div>
          <div className="p-4 flex items-center gap-3 flex-wrap">
            {!running ? (
              <Button onClick={startCamera} disabled={!modelsLoaded}>
                <Camera className="h-4 w-4" /> Start camera
              </Button>
            ) : (
              <Button variant="destructive" onClick={stopCamera}>
                Stop camera
              </Button>
            )}
            <Button variant="outline" onClick={refreshData}>
              Refresh staff
            </Button>
            <div className="ml-auto inline-flex rounded-md border border-border overflow-hidden">
              <button
                onClick={() => setMode("auto")}
                className={`px-3 py-1.5 text-sm inline-flex items-center gap-1 ${mode === "auto" ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`}
              >
                <Zap className="h-3.5 w-3.5" /> Auto
              </button>
              <button
                onClick={() => setMode("in")}
                className={`px-3 py-1.5 text-sm inline-flex items-center gap-1 border-l border-border ${mode === "in" ? "bg-success text-success-foreground" : "hover:bg-muted"}`}
              >
                <LogIn className="h-3.5 w-3.5" /> IN only
              </button>
              <button
                onClick={() => setMode("out")}
                className={`px-3 py-1.5 text-sm inline-flex items-center gap-1 border-l border-border ${mode === "out" ? "bg-warning text-warning-foreground" : "hover:bg-muted"}`}
              >
                <LogOut className="h-3.5 w-3.5" /> OUT only
              </button>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="font-semibold mb-3">Last recognition</h3>
            {lastEvent ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {lastEvent.type === "in" ? (
                    <CheckCircle2 className="h-5 w-5 text-success" />
                  ) : (
                    <XCircle className="h-5 w-5 text-warning" />
                  )}
                  <span className="font-medium text-lg">{lastEvent.name}</span>
                </div>
                <div className="text-sm text-muted-foreground">
                  {lastEvent.department ?? "—"} • {lastEvent.time}
                </div>
                <Badge
                  className={
                    lastEvent.type === "in"
                      ? "bg-success text-success-foreground"
                      : "bg-warning text-warning-foreground"
                  }
                >
                  Punched {lastEvent.type.toUpperCase()}
                </Badge>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No recognition yet.</p>
            )}
          </Card>

          <Card className="p-5 space-y-2 text-sm">
            <h3 className="font-semibold mb-2">How it works</h3>
            <p className="text-muted-foreground">
              • First scan = <b>IN</b>, next = <b>OUT</b>, alternating.
            </p>
            <p className="text-muted-foreground">
              • Rest-eligible staff: up to 4 punches (IN-OUT-IN-OUT).
            </p>
            <p className="text-muted-foreground">• Others: 2 punches (IN-OUT). Extras rejected.</p>
            <p className="text-muted-foreground">
              • Late if first IN is &gt; {settings.late_threshold_minutes} min after{" "}
              {settings.work_start_time}.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
