"use client";
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

const BAR_COLORS = [
  "#94a3b8","#60a5fa","#34d399","#a78bfa","#f472b6",
  "#fbbf24","#22c55e","#0080ff","#f59e0b","#ef4444",
];

export default function FrequencyChart({ symbol }: { symbol: string }) {
  const [freq, setFreq] = useState<number[]>(new Array(10).fill(0.1));

  useEffect(() => {
    const socket = getSocket();

    const handler = (data: { symbol: string; analysis: { frequency: number[] } }) => {
      if (data.symbol !== symbol) return;
      setFreq(data.analysis.frequency);
    };

    socket.on("tick", handler);
    return () => { socket.off("tick", handler); };
  }, [symbol]);

  const max = Math.max(...freq);

  return (
    <div className="glass p-4 h-full flex flex-col gap-3">
      <h2 className="text-xs uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
        Digit Frequency
      </h2>
      <div className="flex items-end gap-1 flex-1" style={{ minHeight: "100px" }}>
        {freq.map((f, d) => (
          <div key={d} className="flex flex-col items-center gap-1 flex-1">
            <span className="mono" style={{ fontSize: "0.6rem", color: "var(--text-muted)" }}>
              {(f * 100).toFixed(0)}%
            </span>
            <div
              style={{
                width: "100%",
                height: `${Math.max(4, (f / (max || 0.1)) * 80)}px`,
                background: BAR_COLORS[d],
                borderRadius: "4px 4px 0 0",
                opacity: f === max ? 1 : 0.55,
                transition: "height 0.3s ease",
                boxShadow: f === max ? `0 0 8px ${BAR_COLORS[d]}88` : "none",
              }}
            />
            <span className="mono font-bold" style={{ fontSize: "0.75rem", color: BAR_COLORS[d] }}>{d}</span>
          </div>
        ))}
      </div>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Expected: 10% per digit (random baseline)
      </p>
    </div>
  );
}
