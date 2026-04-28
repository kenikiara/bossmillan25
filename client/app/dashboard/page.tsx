"use client";
import { useState } from "react";
import LiveFeed from "@/components/LiveFeed";
import SignalPanel from "@/components/SignalPanel";
import FrequencyChart from "@/components/FrequencyChart";
import TransitionHeatmap from "@/components/TransitionHeatmap";
import MatchesPanel from "@/components/MatchesPanel";

const SYMBOLS = ["R_10", "R_25", "R_50", "R_75", "R_100"];

const IS_PRO = false;

export default function Dashboard() {
  const [symbol, setSymbol] = useState("R_100");

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <header
        className="glass"
        style={{
          margin: "12px 16px 0",
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderRadius: "12px",
        }}
      >
        <div>
          <h1 className="font-bold neon-cyan" style={{ fontSize: "1.25rem", letterSpacing: "-0.02em" }}>
            BossMillan25
          </h1>
          <p className="mono" style={{ fontSize: "0.65rem", color: "var(--text-muted)" }}>
            Deriv Synthetic Indices · Digit Signal Platform
          </p>
        </div>

        {/* Symbol selector for charts */}
        <div style={{ display: "flex", gap: "6px" }}>
          {SYMBOLS.map(s => (
            <button
              key={s}
              onClick={() => setSymbol(s)}
              className="mono"
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "0.75rem",
                border: `1px solid ${s === symbol ? "var(--cyan)" : "var(--border)"}`,
                background: s === symbol ? "rgba(0,128,255,0.12)" : "transparent",
                color: s === symbol ? "var(--cyan)" : "var(--text-muted)",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {s}
            </button>
          ))}
        </div>

        <div
          style={{
            padding: "4px 12px",
            borderRadius: "99px",
            fontSize: "0.75rem",
            border: IS_PRO ? "1px solid var(--gold)" : "1px solid var(--border)",
            color: IS_PRO ? "var(--gold)" : "var(--text-muted)",
            background: IS_PRO ? "rgba(245,158,11,0.1)" : "transparent",
          }}
        >
          {IS_PRO ? "Pro" : "Free"}
        </div>
      </header>

      {/* Main 3-column grid */}
      <main
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "1fr 330px 260px",
          gap: "12px",
          padding: "12px 16px 16px",
          alignItems: "start",
        }}
      >
        {/* Left column: charts */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div style={{ height: "220px" }}>
              <FrequencyChart symbol={symbol} />
            </div>
            <div style={{ height: "220px" }}>
              <LiveFeed symbol={symbol} />
            </div>
          </div>
          <TransitionHeatmap symbol={symbol} />
        </div>

        {/* Middle column: Matches panel (main focus) */}
        <MatchesPanel />

        {/* Right column: general signal panel */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", minHeight: 0 }}>
          <SignalPanel isPro={IS_PRO} />
        </div>
      </main>
    </div>
  );
}
