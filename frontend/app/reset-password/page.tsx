"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, KeyRound, Loader2, Zap } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function ResetPasswordPage() {
  const [step, setStep] = useState<"request" | "confirm" | "done">("request");
  const [email, setEmail] = useState("");
  const [uid, setUid] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/request/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not request reset.");
      setMessage(data.detail);
      if (data.uid && data.token) {
        setUid(data.uid);
        setToken(data.token);
      }
      setStep("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/auth/password-reset/confirm/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: uid.trim(), token: token.trim(), new_password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not reset password.");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="panel" style={{ width: "100%", maxWidth: 440, padding: 28, borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span className="brand-mark"><Zap size={18} fill="currentColor" /></span>
          <strong style={{ fontSize: 18 }}>orbit<span className="brand-light">desk</span></strong>
        </div>

        <h1 style={{ fontSize: 22, marginBottom: 6 }}>Reset password</h1>
        <p style={{ fontSize: 13, opacity: 0.72, marginBottom: 18 }}>
          Recover access to your OrbitDesk workspace.
        </p>

        {error && <div className="od-alert err" style={{ marginBottom: 12 }}>{error}</div>}
        {message && step !== "done" && <div className="od-alert ok" style={{ marginBottom: 12 }}>{message}</div>}

        {step === "request" && (
          <form onSubmit={handleRequest} className="settings-fields" style={{ width: "100%" }}>
            <label>
              Account email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </label>
            <button type="submit" className="button button-primary" disabled={loading} style={{ width: "100%", justifyContent: "center" }}>
              {loading ? <Loader2 size={15} className="od-spin" /> : <KeyRound size={15} />}
              {loading ? "Generating link..." : "Request reset token"}
            </button>
          </form>
        )}

        {step === "confirm" && (
          <form onSubmit={handleConfirm} className="settings-fields" style={{ width: "100%" }}>
            <label>
              Reset UID
              <input required value={uid} onChange={(e) => setUid(e.target.value)} placeholder="Paste UID" />
            </label>
            <label>
              Reset token
              <input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste reset token" />
            </label>
            <label>
              New password (min 8 chars)
              <input type="password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Strong new password" />
            </label>
            <button type="submit" className="button button-primary" disabled={loading} style={{ width: "100%", justifyContent: "center" }}>
              {loading ? <Loader2 size={15} className="od-spin" /> : <KeyRound size={15} />}
              {loading ? "Updating password..." : "Update password"}
            </button>
          </form>
        )}

        {step === "done" && (
          <div className="od-alert ok" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={16} />
            Password updated! <Link href="/auth" className="od-link" style={{ marginLeft: 4 }}>Sign in now</Link>
          </div>
        )}

        <p style={{ fontSize: 12, opacity: 0.7, marginTop: 16, textAlign: "center" }}>
          <Link href="/auth" className="od-link">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}