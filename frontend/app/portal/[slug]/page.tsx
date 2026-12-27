"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Loader2, Send, Zap } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function CustomerPortalPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";

  const [orgName, setOrgName] = useState("Support Portal");
  const [brandColor, setBrandColor] = useState("#7c3aed");
  const [notFound, setNotFound] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState("medium");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    fetch(`${API_URL}/public/portal/${encodeURIComponent(slug)}/`)
      .then(async (res) => {
        if (!res.ok) {
          setNotFound(true);
          return;
        }
        const data = await res.json();
        setOrgName(data.name || "Support Portal");
        setBrandColor(data.brand_color || "#7c3aed");
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/public/portal/${encodeURIComponent(slug)}/tickets/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requester_name: name.trim(),
          requester_email: email.trim(),
          subject: subject.trim(),
          priority,
          body: body.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not submit your request.");
      setReference(data.reference || data.id?.slice(0, 8)?.toUpperCase());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="panel" style={{ width: "100%", maxWidth: 520, padding: 30, borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span className="brand-mark" style={{ background: brandColor }}>
            <Zap size={18} fill="currentColor" />
          </span>
          <div>
            <strong style={{ fontSize: 17, display: "block" }}>{orgName}</strong>
            <small style={{ opacity: 0.65 }}>Customer Support Portal</small>
          </div>
        </div>

        {notFound ? (
          <div className="od-alert err">This support portal does not exist or is unavailable.</div>
        ) : reference ? (
          <div className="od-stack" style={{ gap: 14 }}>
            <div className="od-alert ok" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <CheckCircle2 size={18} />
              <div>
                <strong>Request received!</strong> Reference: <code>#{reference}</code>
              </div>
            </div>
            <p style={{ fontSize: 13, opacity: 0.78 }}>
              Our support team has been notified and will reply to <strong>{email}</strong> shortly.
            </p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setReference(null);
                setSubject("");
                setBody("");
              }}
            >
              Submit another request
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="settings-fields" style={{ width: "100%" }}>
            {error && <div className="od-alert err">{error}</div>}
            <label>
              Your name
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Neha Kapoor" />
            </label>
            <label>
              Email address
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <label>
              Subject
              <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="How can we help?" />
            </label>
            <label>
              Priority
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            <label>
              Message
              <textarea
                required
                rows={4}
                className="od-textarea"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Describe your issue in detail..."
              />
            </label>
            <button
              type="submit"
              className="button button-primary"
              disabled={loading}
              style={{ width: "100%", justifyContent: "center", background: brandColor, borderColor: brandColor }}
            >
              {loading ? <Loader2 size={15} className="od-spin" /> : <Send size={15} />}
              {loading ? "Submitting..." : "Submit support request"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}