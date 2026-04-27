"use client";
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";

export default function TransitionHeatmap({ symbol }: { symbol: string }) {
  const [matrix, setMatrix] = useState<number[][]>(
    Array.from({ length: 10 }, () => new Array(10).fill(0.1))
  );

  useEffect(() => {
    const socket = getSocket();

    const handler = (data: { symbol: string; analysis: { transitions: number[][] } }) => {
      if (data.symbol !== symbol) return;
      setMatrix(data.analysis.transitions);
    };

    socket.on("tick", handler);
    return () => { socket.off("tick", handler); };
  }, [symbol]);

  function cellColor(value: number): string {
    // 0.0 → dark, 0.5+ → bright cyan
    const intensity = Math.min(1, value / 0.3);
    const r = Math.round(0 + intensity * 0);
    const g = Math.round(128 * intensity);
    const b = Math.round(128 + intensity * 127);
    return `rgba(${r},${g},${b},${0.15 + intensity * 0.8})`;
  }

  return (
    <div className="glass p-4 flex flex-col gap-3">
      <h2 className="text-xs uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
        Transition Matrix
      </h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={{ width: "1.5rem" }} />
              {Array.from({ length: 10 }, (_, i) => (
                <th key={i} className="mono" style={{ fontSize: "0.65rem", color: "var(--text-muted)", padding: "2px 4px" }}>
                  {i}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, from) => (
              <tr key={from}>
                <td className="mono" style={{ fontSize: "0.65rem", color: "var(--text-muted)", paddingRight: "4px" }}>
                  {from}
                </td>
                {row.map((val, to) => (
                  <td
                    key={to}
                    title={`${from}→${to}: ${(val * 100).toFixed(1)}%`}
                    style={{
                      background: cellColor(val),
                      width: "1.8rem",
                      height: "1.8rem",
                      borderRadius: "3px",
                      border: "1px solid rgba(255,255,255,0.04)",
                      transition: "background 0.3s ease",
                    }}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Row = current digit · Column = next digit · Brighter = more likely
      </p>
    </div>
  );
}
