"use client";
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

interface Signal {
  id: number;
  symbol: string;
  digit: number;
  confidence: number;
  tick: number;
  receivedAt: number;
}

export default function SignalPanel({ isPro }: { isPro: boolean }) {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [counter, setCounter] = useState(0);

  useEffect(() => {
    const socket = getSocket();

    const handler = (data: Omit<Signal, "id" | "receivedAt">) => {
      setSignals(prev => {
        const entry: Signal = { ...data, id: counter, receivedAt: Date.now() };
        return [entry, ...prev].slice(0, 20);
      });
      setCounter(c => c + 1);
    };

    socket.on("signal", handler);
    return () => { socket.off("signal", handler); };
  }, [counter]);

  const latest = signals[0];

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Latest signal — hero card */}
      <div
        className="glass p-6 flex flex-col items-center justify-center gap-3 relative overflow-hidden"
        style={{ minHeight: "180px" }}
      >
        <span className="text-xs uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
          Latest Signal
        </span>

        {latest ? (
          <>
            {/* Blurred overlay for free users */}
            {!isPro && (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center z-10 rounded-xl"
                style={{ backdropFilter: "blur(12px)", background: "rgba(2,6,23,0.6)" }}
              >
                <span style={{ color: "var(--gold)", fontSize: "1.5rem" }}>🔒</span>
                <p className="text-sm mt-2" style={{ color: "var(--text-muted)" }}>Pro only</p>
              </div>
            )}
            <div
              className="signal-pulse rounded-full flex items-center justify-center mono font-bold"
              style={{
                width: "80px",
                height: "80px",
                fontSize: "2.5rem",
                background: "rgba(34,197,94,0.12)",
                border: "2px solid var(--green)",
                color: "var(--green)",
              }}
            >
              {latest.digit}
            </div>
            <div className="text-center">
              <p className="neon-green font-bold text-xl mono">{latest.confidence.toFixed(1)}%</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                {latest.symbol} · {new Date(latest.receivedAt).toLocaleTimeString()}
              </p>
            </div>
          </>
        ) : (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>No signal yet — building model…</p>
        )}
      </div>

      {/* Signal history */}
      <div className="glass p-4 flex flex-col gap-2 flex-1 overflow-hidden">
        <h3 className="text-xs uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
          Signal History
        </h3>
        <div className="overflow-y-auto flex flex-col gap-1" style={{ maxHeight: "100%" }}>
          {signals.slice(1).map(s => (
            <div
              key={s.id}
              className="fade-in flex items-center justify-between rounded-lg px-3 py-2"
              style={{ background: "var(--bg-muted)", fontSize: "0.8rem" }}
            >
              <span className="mono" style={{ color: "var(--green)" }}>Digit {s.digit}</span>
              <span style={{ color: "var(--text-muted)" }}>{s.symbol}</span>
              <span className="mono" style={{ color: "var(--cyan)" }}>
                {isPro ? `${s.confidence.toFixed(1)}%` : "••••"}
              </span>
            </div>
          ))}
          {signals.length <= 1 && (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>Waiting for signals…</p>
          )}
        </div>
      </div>
    </div>
  );
}
