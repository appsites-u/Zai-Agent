import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/workspace/theme";
export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password — Zai Agent" },
      { name: "description", content: "Securely reset your Zai Agent password." },
      { property: "og:title", content: "Reset password — Zai Agent" },
      { property: "og:description", content: "Secure account recovery for Zai Agent." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});
function ResetPassword() {
  const [valid, setValid] = useState(false);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = Route.useNavigate();
  useEffect(() => {
    setValid(new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery");
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setMessage(
      error
        ? "Password could not be reset. Request a new recovery link."
        : "Password updated. You can sign in now.",
    );
    setBusy(false);
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Reset password</h1>
        <ThemeToggle />
      </div>
      {valid ? (
        <form className="space-y-5" onSubmit={submit}>
          <label className="block text-sm">
            New password
            <Input
              className="mt-2"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button disabled={busy}>Update password</Button>
        </form>
      ) : (
        <p className="text-muted-foreground">
          Open this page using the password recovery link in your email.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <Button variant="outline" onClick={() => navigate({ to: "/auth" })}>
        Back to sign in
      </Button>
    </main>
  );
}
