"use client";
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

const SYMBOLS = ["R_10", "R_25", "R_50", "R_75", "R_100"];

const SYMBOL_LABELS: Record<string, string> = {
  R_10:  "Volatility 10 Index",
  R_25:  "Volatility 25 Index",
  R_50:  "Volatility 50 Index",
  R_75:  "Volatility 75 Index",
  R_100: "Volatility 100 Index",
};

const DIGIT_COLORS: Record<number, string> = {
  0: "#94a3b8", 1: "#60a5fa", 2: "#34d399", 3: "#a78bfa", 4: "#f472b6",
  5: "#fbbf24", 6: "#22c55e", 7: "#0080ff", 8: "#f59e0b", 9: "#ef4444",
};

interface MatchAnalysis {
  symbol: string;
  predictedDigit: number;
  confidence: number;
  strength: "STRONG" | "MODERATE" | "WEAK";
  maxEntries: number;
  coldDigits: number[];
  hotDigits: number[];
  absenceTicks: number;
  ticksAnalyzed: number;
}

function ConfidenceBar({ value, color }: { value: number; color: string }) {
  return (
    <div
      style={{
        background: "rgba(255,255,255,0.06)",
        borderRadius: "99px",
        height: "8px",
        overflow: "hidden",
        width: "100%",
      }}
    >
      <div
        style={{
          height: "100%",
          width: `${value}%`,
          background: color,
          borderRadius: "99px",
          transition: "width 0.5s ease",
          boxShadow: `0 0 10px ${color}80`,
        }}
      />
    </div>
  );
}

export default function MatchesPanel() {
  const [selectedSymbol, setSelectedSymbol] = useState("R_100");
  const [analyses, setAnalyses] = useState<Record<string, MatchAnalysis>>({});

  useEffect(() => {
    const socket = getSocket();
    const handler = (data: MatchAnalysis) => {
      setAnalyses(prev => ({ ...prev, [data.symbol]: data }));
    };
    socket.on("match-update", handler);
    return () => { socket.off("match-update", handler); };
  }, []);

  const a = analyses[selectedSymbol];

  const strengthColor =
    a?.strength === "STRONG"   ? "var(--green)" :
    a?.strength === "MODERATE" ? "#f97316"      : "var(--text-muted)";

  const confColor =
    !a            ? "#6b7280" :
    a.confidence >= 55 ? "#22c55e" :
    a.confidence >= 42 ? "#f97316" : "#6b7280";

  const digitColor = a ? DIGIT_COLORS[a.predictedDigit] : "#6b7280";

  return (
    <div
      className="glass"
      style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "14px", height: "100%" }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <h2 className="font-bold neon-cyan" style={{ fontSize: "1rem" }}>
            Matches Signal
          </h2>
          <p className="mono" style={{ fontSize: "0.6rem", color: "var(--text-muted)", marginTop: "2px" }}>
            Digits · Matches/Differs
          </p>
        </div>
        {a && (
          <span
            className="mono font-bold"
            style={{
              fontSize: "0.65rem",
              padding: "3px 9px",
              borderRadius: "99px",
              border: `1px solid ${strengthColor}`,
              color: strengthColor,
              letterSpacing: "0.05em",
            }}
          >
            {a.strength}
          </span>
        )}
      </div>

      {/* Symbol selector */}
      <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
        {SYMBOLS.map(s => (
          <button
            key={s}
            onClick={() => setSelectedSymbol(s)}
            className="mono"
            style={{
              padding: "3px 9px",
              borderRadius: "6px",
              fontSize: "0.68rem",
              border: `1px solid ${s === selectedSymbol ? "var(--cyan)" : "var(--border)"}`,
              background: s === selectedSymbol ? "rgba(0,128,255,0.12)" : "transparent",
              color: s === selectedSymbol ? "var(--cyan)" : "var(--text-muted)",
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            {s}
          </button>
        ))}
      </div>

      {a ? (
        <>
          {/* Predicted digit + confidence */}
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              className="match-digit-pulse mono font-bold"
              style={{
                width: "76px",
                height: "76px",
                borderRadius: "50%",
                border: `2px solid ${digitColor}`,
                background: `${digitColor}18`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "2.4rem",
                color: digitColor,
                flexShrink: 0,
                boxShadow: `0 0 20px ${digitColor}40`,
              }}
            >
              {a.predictedDigit}
            </div>

            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>Confidence</span>
                <span className="mono font-bold" style={{ fontSize: "0.95rem", color: confColor }}>
                  {a.confidence}%
                </span>
              </div>
              <ConfidenceBar value={a.confidence} color={confColor} />
              <p style={{ fontSize: "0.62rem", color: "var(--text-muted)" }}>
                Absent{" "}
                <span className="mono" style={{ color: "var(--cyan)" }}>{a.absenceTicks}</span>
                {" "}ticks · last{" "}
                <span className="mono">{a.ticksAnalyzed}</span> ticks analyzed
              </p>
            </div>
          </div>

          {/* Cold / Hot rows */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div style={{ background: "var(--bg-muted)", borderRadius: "8px", padding: "8px 10px" }}>
              <p style={{
                fontSize: "0.58rem", color: "var(--text-muted)", marginBottom: "6px",
                textTransform: "uppercase", letterSpacing: "0.07em",
              }}>
                Cold — Due
              </p>
              <div style={{ display: "flex", gap: "5px" }}>
                {a.coldDigits.map((d, i) => (
                  <span
                    key={d}
                    className="mono font-bold"
                    style={{
                      padding: "3px 7px",
                      borderRadius: "5px",
                      fontSize: "0.8rem",
                      background: `${DIGIT_COLORS[d]}18`,
                      color: DIGIT_COLORS[d],
                      border: `1px solid ${DIGIT_COLORS[d]}50`,
                      opacity: i === 0 ? 1 : 0.55,
                    }}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>

            <div style={{ background: "var(--bg-muted)", borderRadius: "8px", padding: "8px 10px" }}>
              <p style={{
                fontSize: "0.58rem", color: "var(--text-muted)", marginBottom: "6px",
                textTransform: "uppercase", letterSpacing: "0.07em",
              }}>
                Hot — Avoid
              </p>
              <div style={{ display: "flex", gap: "5px" }}>
                {a.hotDigits.map((d, i) => (
                  <span
                    key={d}
                    className="mono"
                    style={{
                      padding: "3px 7px",
                      borderRadius: "5px",
                      fontSize: "0.8rem",
                      background: "rgba(239,68,68,0.08)",
                      color: "#ef4444",
                      border: "1px solid rgba(239,68,68,0.25)",
                      opacity: i === 0 ? 1 : 0.55,
                    }}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Max entries */}
          <div
            style={{
              background: "rgba(34,197,94,0.06)",
              border: "1px solid rgba(34,197,94,0.2)",
              borderRadius: "8px",
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <p style={{ fontSize: "0.7rem", color: "var(--green)", fontWeight: 600 }}>
                Max Entries
              </p>
              <p style={{ fontSize: "0.6rem", color: "var(--text-muted)", marginTop: "1px" }}>
                Stop after {a.maxEntries} {a.maxEntries === 1 ? "loss" : "losses"}
              </p>
            </div>
            <div style={{ display: "flex", gap: "5px", alignItems: "center" }}>
              {Array.from({ length: a.maxEntries }).map((_, i) => (
                <div
                  key={i}
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "50%",
                    background: "var(--green)",
                    boxShadow: "0 0 6px rgba(34,197,94,0.6)",
                  }}
                />
              ))}
              <span className="mono font-bold" style={{ color: "var(--green)", fontSize: "1.1rem", marginLeft: "4px" }}>
                ×{a.maxEntries}
              </span>
            </div>
          </div>

          {/* Trade instructions */}
          <div
            style={{
              background: "var(--bg-muted)",
              borderRadius: "8px",
              padding: "12px 14px",
              flex: 1,
            }}
          >
            <p style={{
              fontSize: "0.65rem",
              color: "var(--cyan)",
              fontWeight: 700,
              marginBottom: "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}>
              How to take this trade
            </p>
            <ol style={{ paddingLeft: "14px", margin: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
              {[
                { text: "Open app.deriv.com", highlight: false },
                { text: `Select: ${SYMBOL_LABELS[selectedSymbol]}`, highlight: false },
                { text: "Trade type → Digits → Matches/Differs", highlight: false },
                { text: `Set "Last digit" to: ${a.predictedDigit}`, highlight: true },
                { text: "Duration: 1 Tick", highlight: false },
                { text: "Set a fixed stake amount", highlight: false },
                { text: "Click BUY · watch the last digit", highlight: false },
                { text: `Loss? Retry up to ${a.maxEntries - 1} more time${a.maxEntries - 1 !== 1 ? "s" : ""}, then stop`, highlight: false },
              ].map((step, i) => (
                <li
                  key={i}
                  style={{
                    fontSize: "0.72rem",
                    color: step.highlight ? "var(--text)" : "var(--text-muted)",
                    fontWeight: step.highlight ? 700 : 400,
                  }}
                >
                  {step.highlight ? (
                    <span style={{ color: digitColor }}>{step.text}</span>
                  ) : step.text}
                </li>
              ))}
            </ol>
          </div>
        </>
      ) : (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
            fontSize: "0.8rem",
            textAlign: "center",
            padding: "24px",
          }}
        >
          Building analysis…<br />
          <span style={{ fontSize: "0.65rem", marginTop: "4px", display: "block" }}>
            Waiting for live ticks
          </span>
        </div>
      )}
    </div>
  );
}
