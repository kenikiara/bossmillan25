"use client";
import { useEffect, useState } from "react";

interface Signal {
  _id: string;
  symbol: string;
  digit: number;
  confidence: number;
  tick: number;
  createdAt: string;
}

export default function AdminPanel() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [threshold, setThreshold] = useState(95);
  const [status, setStatus] = useState("");
  const [token, setToken] = useState("");

  useEffect(() => {
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000"}/api/signals`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(setSignals)
      .catch(() => setStatus("Failed to load signals"));
  }, [token]);

  async function updateThreshold() {
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000"}/api/admin/threshold`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ threshold }),
        }
      );
      const data = await res.json();
      setStatus(res.ok ? `Threshold updated to ${data.threshold}%` : data.error);
    } catch {
      setStatus("Request failed");
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", padding: "24px" }}>
      <h1 className="font-bold neon-gold" style={{ fontSize: "1.5rem", marginBottom: "24px" }}>
        Admin Panel
      </h1>

      {/* Auth token input */}
      <div className="glass p-4" style={{ marginBottom: "16px", maxWidth: "480px" }}>
        <label className="text-xs uppercase tracking-widest block mb-2" style={{ color: "var(--text-muted)" }}>
          JWT Token
        </label>
        <input
          type="password"
          value={token}
          onChange={e => setToken(e.target.value)}
          placeholder="Paste your JWT here"
          style={{
            width: "100%",
            background: "var(--bg-muted)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            padding: "8px 12px",
            color: "var(--text)",
            fontSize: "0.875rem",
            outline: "none",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        />
      </div>

      {/* Threshold control */}
      <div className="glass p-4" style={{ marginBottom: "16px", maxWidth: "480px" }}>
        <label className="text-xs uppercase tracking-widest block mb-2" style={{ color: "var(--text-muted)" }}>
          Signal Threshold (%)
        </label>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <input
            type="number"
            min={50}
            max={99.9}
            step={0.5}
            value={threshold}
            onChange={e => setThreshold(parseFloat(e.target.value))}
            style={{
              flex: 1,
              background: "var(--bg-muted)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              padding: "8px 12px",
              color: "var(--text)",
              fontSize: "0.875rem",
              outline: "none",
              fontFamily: "'JetBrains Mono', monospace",
            }}
          />
          <button
            onClick={updateThreshold}
            style={{
              padding: "8px 16px",
              borderRadius: "8px",
              background: "rgba(245,158,11,0.15)",
              border: "1px solid var(--gold)",
              color: "var(--gold)",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: 600,
            }}
          >
            Apply
          </button>
        </div>
        {status && (
          <p className="text-xs mt-2 mono" style={{ color: "var(--green)" }}>{status}</p>
        )}
      </div>

      {/* Signal history table */}
      <div className="glass p-4" style={{ overflowX: "auto" }}>
        <h2 className="text-xs uppercase tracking-widest mb-3" style={{ color: "var(--text-muted)" }}>
          Recent Signals ({signals.length})
        </h2>
        {signals.length > 0 ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ color: "var(--text-muted)" }}>
                {["Symbol","Digit","Confidence","Tick Price","Time"].map(h => (
                  <th key={h} style={{ textAlign: "left", padding: "6px 12px", borderBottom: "1px solid var(--border)" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {signals.map(s => (
                <tr key={s._id} style={{ borderBottom: "1px solid rgba(51,65,85,0.4)" }}>
                  <td className="mono" style={{ padding: "6px 12px", color: "var(--cyan)" }}>{s.symbol}</td>
                  <td className="mono" style={{ padding: "6px 12px", color: "var(--green)" }}>{s.digit}</td>
                  <td className="mono" style={{ padding: "6px 12px", color: "var(--gold)" }}>{s.confidence.toFixed(1)}%</td>
                  <td className="mono" style={{ padding: "6px 12px" }}>{s.tick}</td>
                  <td style={{ padding: "6px 12px", color: "var(--text-muted)" }}>
                    {new Date(s.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>Enter a token above to load signals.</p>
        )}
      </div>
    </div>
  );
}
