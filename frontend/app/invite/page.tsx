"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2, ShieldCheck, Zap } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token, setToken] = useState(params.get("token") || "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [doneOrg, setDoneOrg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/accept-invite/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token.trim(),
          name: name.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Could not accept invitation.");
      }
      if (data.access) {
        window.localStorage.setItem("orbitdesk_token", data.access);
      }
      setDoneOrg(data.organization?.name || "your workspace");
      setTimeout(() => router.replace("/"), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept invite.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 440,
          padding: 28,
          borderRadius: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span className="brand-mark">
            <Zap size={18} fill="currentColor" />
          </span>
          <strong style={{ fontSize: 18 }}>
            orbit<span className="brand-light">desk</span>
          </strong>
        </div>

        <h1 style={{ fontSize: 22, marginBottom: 6 }}>Accept workspace invite</h1>
        <p style={{ fontSize: 13, opacity: 0.72, marginBottom: 18 }}>
          Set your name and password to join your team on OrbitDesk.
        </p>

        {doneOrg ? (
          <div className="od-alert ok" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={16} />
            Joined {doneOrg}! Redirecting...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="settings-fields" style={{ width: "100%" }}>
            {error && <div className="od-alert err">{error}</div>}

            <label>
              Invite token
              <input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your invite token"
                required
              />
            </label>

            <label>
              Full name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Priya Shah"
                required
              />
            </label>

            <label>
              Create password (min 8 chars)
              <input
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a strong password"
                required
              />
            </label>

            <button
              type="submit"
              className="button button-primary"
              disabled={loading}
              style={{ width: "100%", justifyContent: "center" }}
            >
              {loading ? <Loader2 size={15} className="od-spin" /> : <ShieldCheck size={15} />}
              {loading ? "Joining workspace..." : "Accept invite & sign in"}
            </button>
          </form>
        )}

        <p style={{ fontSize: 12, opacity: 0.7, marginTop: 16, textAlign: "center" }}>
          Already have an account?{" "}
          <Link href="/auth" className="od-link">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center" }}>Loading invite...</div>}>
      <AcceptInviteForm />
    </Suspense>
  );
}