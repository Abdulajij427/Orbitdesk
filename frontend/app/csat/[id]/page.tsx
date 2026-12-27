"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, ThumbsDown, ThumbsUp, Zap } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function CsatSurveyPage() {
  const params = useParams<{ id: string }>();
  const ticketId = params?.id || "";
  const [rating, setRating] = useState<"good" | "bad" | null>(null);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return;
    setError("");
    try {
      const res = await fetch(`${API_URL}/public/csat/${encodeURIComponent(ticketId)}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not submit feedback.");
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save feedback.");
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="panel" style={{ width: "100%", maxWidth: 440, padding: 28, borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span className="brand-mark"><Zap size={18} fill="currentColor" /></span>
          <strong style={{ fontSize: 18 }}>orbit<span className="brand-light">desk</span></strong>
        </div>

        <h1 style={{ fontSize: 22, marginBottom: 6 }}>How was your support?</h1>
        <p style={{ fontSize: 13, opacity: 0.72, marginBottom: 18 }}>
          Rate your experience for ticket <code>#{ticketId.slice(0, 8)}</code>.
        </p>

        {submitted ? (
          <div className="od-alert ok" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={16} /> Thank you! Your feedback has been recorded.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="settings-fields" style={{ width: "100%" }}>
            {error && <div className="od-alert err">{error}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button
                type="button"
                className={`button ${rating === "good" ? "button-primary" : "button-secondary"}`}
                style={{ justifyContent: "center" }}
                onClick={() => setRating("good")}
              >
                <ThumbsUp size={16} /> Good
              </button>
              <button
                type="button"
                className={`button ${rating === "bad" ? "button-primary" : "button-secondary"}`}
                style={{ justifyContent: "center" }}
                onClick={() => setRating("bad")}
              >
                <ThumbsDown size={16} /> Needs work
              </button>
            </div>
            <label>
              Comment (optional)
              <textarea
                rows={3}
                className="od-textarea"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tell us what went well or what we can improve..."
              />
            </label>
            <button
              type="submit"
              className="button button-primary"
              disabled={!rating}
              style={{ width: "100%", justifyContent: "center" }}
            >
              Submit feedback
            </button>
          </form>
        )}
      </div>
    </div>
  );
}