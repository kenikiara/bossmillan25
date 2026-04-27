"use client";
import { useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";

interface TickEntry {
  id: number;
  symbol: string;
  digit: number;
  price: number;
  timestamp: number;
}

const DIGIT_COLORS: Record<number, string> = {
  0: "#94a3b8", 1: "#60a5fa", 2: "#34d399", 3: "#a78bfa", 4: "#f472b6",
  5: "#fbbf24", 6: "#22c55e", 7: "#0080ff", 8: "#f59e0b", 9: "#ef4444",
};

export default function LiveFeed({ symbol }: { symbol: string }) {
  const [ticks, setTicks] = useState<TickEntry[]>([]);
  const counter = useRef(0);

  useEffect(() => {
    const socket = getSocket();

    const handler = (data: { symbol: string; tick: { price: number; timestamp: number }; digit: number }) => {
      if (data.symbol !== symbol) return;
      setTicks(prev => {
        const entry: TickEntry = {
          id: counter.current++,
          symbol: data.symbol,
          digit: data.digit,
          price: data.tick.price,
          timestamp: data.tick.timestamp,
        };
        return [entry, ...prev].slice(0, 80);
      });
    };

    socket.on("tick", handler);
    return () => { socket.off("tick", handler); };
  }, [symbol]);

  return (
    <div className="glass p-4 flex flex-col gap-2 h-full overflow-hidden">
      <h2 className="text-xs uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
        Live Feed — {symbol}
      </h2>
      <div className="flex flex-wrap gap-1 overflow-y-auto" style={{ maxHeight: "calc(100% - 2rem)" }}>
        {ticks.map(t => (
          <span
            key={t.id}
            className="digit-badge fade-in mono text-xs"
            style={{
              background: `${DIGIT_COLORS[t.digit]}22`,
              borderColor: `${DIGIT_COLORS[t.digit]}55`,
              color: DIGIT_COLORS[t.digit],
              width: "2rem",
              height: "2rem",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "6px",
              border: "1px solid",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: "0.875rem",
            }}
            title={`${t.price} @ ${new Date(t.timestamp).toLocaleTimeString()}`}
          >
            {t.digit}
          </span>
        ))}
        {ticks.length === 0 && (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>Waiting for ticks…</p>
        )}
      </div>
    </div>
  );
}
