import { supabase } from "@/lib/local-db";

const UNLOCK_KEY = "admin_unlocked_until";
const UNLOCK_MS = 30 * 60 * 1000; // 30 min

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function getStoredHash(): Promise<string | null> {
  const { data } = await supabase.from("settings").select("admin_password_hash").eq("id", 1).maybeSingle();
  return (data?.admin_password_hash ?? null) as string | null;
}

export async function setAdminPassword(newPassword: string): Promise<void> {
  const hash = await sha256(newPassword);
  const { error } = await supabase.from("settings").update({ admin_password_hash: hash }).eq("id", 1);
  if (error) throw error;
}

export async function verifyPassword(password: string): Promise<boolean> {
  const stored = await getStoredHash();
  if (!stored) return false;
  const hash = await sha256(password);
  return hash === stored;
}

export function isUnlocked(): boolean {
  const v = sessionStorage.getItem(UNLOCK_KEY);
  if (!v) return false;
  return Date.now() < Number(v);
}

export function markUnlocked() {
  sessionStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_MS));
}

export function lock() {
  sessionStorage.removeItem(UNLOCK_KEY);
}
