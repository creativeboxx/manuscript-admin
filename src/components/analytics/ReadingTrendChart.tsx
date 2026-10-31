"use client";

import React, { useState } from "react";
import styles from "./analytics.module.css";
import type { TrendPoint } from "@/lib/types/analytics";

interface ReadingTrendChartProps {
  trendPoints: TrendPoint[];
}

export function ReadingTrendChart({ trendPoints }: ReadingTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!trendPoints || trendPoints.length === 0) {
    return (
      <div className={styles.sectionCard}>
        <div className={styles.cardHeaderRow}>
          <h3 className={styles.cardTitle}>Reading & Ingestion Trends</h3>
        </div>
        <div className={styles.stateSubtitle} style={{ padding: "2rem 0", textAlign: "center" }}>
          No trend activity recorded for the selected timeframe.
        </div>
      </div>
    );
  }

  // Calculate scaling
  const maxVal = Math.max(
    ...trendPoints.flatMap((p) => [p.readersCount, p.downloadsCount, p.startsCount]),
    4 // min ceiling so empty or 1-value charts still have grid lines
  );

  const viewBoxWidth = 800;
  const viewBoxHeight = 220;
  const paddingLeft = 45;
  const paddingRight = 25;
  const paddingTop = 25;
  const paddingBottom = 35;

  const chartWidth = viewBoxWidth - paddingLeft - paddingRight;
  const chartHeight = viewBoxHeight - paddingTop - paddingBottom;

  const getX = (index: number) => {
    if (trendPoints.length === 1) {
      return paddingLeft + chartWidth / 2;
    }
    return paddingLeft + (index / (trendPoints.length - 1)) * chartWidth;
  };

  const getY = (val: number) => {
    const ratio = val / maxVal;
    return paddingTop + chartHeight - ratio * chartHeight;
  };

  // Build path strings
  const buildPath = (key: "readersCount" | "downloadsCount" | "startsCount") => {
    if (trendPoints.length === 0) return "";
    return trendPoints.reduce((acc, point, idx) => {
      const x = getX(idx);
      const y = getY(point[key]);
      return idx === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : `${acc} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }, "");
  };

  const readersPath = buildPath("readersCount");
  const downloadsPath = buildPath("downloadsCount");
  const startsPath = buildPath("startsCount");

  // Y-axis grid levels (4 steps)
  const ySteps = [0, 0.25, 0.5, 0.75, 1];

  const activePoint = hoveredIdx !== null ? trendPoints[hoveredIdx] : null;

  return (
    <div className={styles.sectionCard}>
      <div className={styles.cardHeaderRow}>
        <div>
          <h3 className={styles.cardTitle}>Reading & Ingestion Trends</h3>
          <span className={styles.cardSubtitle}>
            Daily activity across unique readers, downloads, and reading starts
          </span>
        </div>

        <div className={styles.chartLegend}>
          <div className={styles.legendItem}>
            <span className={`${styles.legendDot} ${styles.dotTeal}`} />
            <span>Unique Readers</span>
          </div>
          <div className={styles.legendItem}>
            <span className={`${styles.legendDot} ${styles.dotBlue}`} />
            <span>Downloads</span>
          </div>
          <div className={styles.legendItem}>
            <span className={`${styles.legendDot} ${styles.dotAmber}`} />
            <span>Reading Starts</span>
          </div>
        </div>
      </div>

      <div className={styles.svgWrapper}>
        {activePoint && (
          <div
            style={{
              position: "absolute",
              top: 8,
              right: 12,
              background: "rgba(9, 26, 30, 0.95)",
              border: "1px solid rgba(45, 212, 191, 0.3)",
              borderRadius: "0.375rem",
              padding: "0.4rem 0.65rem",
              fontSize: "0.75rem",
              zIndex: 10,
              pointerEvents: "none",
              display: "flex",
              flexDirection: "column",
              gap: "0.2rem",
            }}
          >
            <div style={{ fontWeight: 600, color: "#f8fafc", borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "2px" }}>
              {activePoint.label}
            </div>
            <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
              <span style={{ color: "#2dd4bf" }}>Readers: {activePoint.readersCount}</span>
              <span style={{ color: "#38bdf8" }}>Downloads: {activePoint.downloadsCount}</span>
              <span style={{ color: "#fbbf24" }}>Starts: {activePoint.startsCount}</span>
            </div>
          </div>
        )}

        <svg
          className={styles.svgElement}
          viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="readersGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {ySteps.map((step) => {
            const y = paddingTop + chartHeight - step * chartHeight;
            const val = Math.round(step * maxVal);
            return (
              <g key={step}>
                <line
                  x1={paddingLeft}
                  y1={y}
                  x2={viewBoxWidth - paddingRight}
                  y2={y}
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeDasharray={step > 0 ? "4 4" : undefined}
                />
                <text
                  x={paddingLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="system-ui, sans-serif"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Lines */}
          <path
            d={downloadsPath}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={startsPath}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={readersPath}
            fill="none"
            stroke="#2dd4bf"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data Points and Hover targets */}
          {trendPoints.map((point, idx) => {
            const x = getX(idx);
            const yR = getY(point.readersCount);
            const yD = getY(point.downloadsCount);
            const yS = getY(point.startsCount);
            const isHovered = hoveredIdx === idx;

            // X-axis label display spacing
            const stepSkip = Math.max(1, Math.floor(trendPoints.length / 7));
            const showXLabel = idx % stepSkip === 0 || idx === trendPoints.length - 1;

            return (
              <g
                key={point.timestampEpochMs || idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: "pointer" }}
              >
                {/* Active vertical hover marker */}
                {isHovered && (
                  <line
                    x1={x}
                    y1={paddingTop}
                    x2={x}
                    y2={paddingTop + chartHeight}
                    stroke="rgba(45, 212, 191, 0.5)"
                    strokeDasharray="2 2"
                  />
                )}

                {/* Circles */}
                <circle cx={x} cy={yD} r={isHovered ? 4.5 : 2.5} fill="#38bdf8" />
                <circle cx={x} cy={yS} r={isHovered ? 4.5 : 2.5} fill="#fbbf24" />
                <circle cx={x} cy={yR} r={isHovered ? 5.5 : 3.5} fill="#2dd4bf" stroke="#091a1e" strokeWidth={1.5} />

                {/* X label */}
                {showXLabel && (
                  <text
                    x={x}
                    y={viewBoxHeight - 10}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="system-ui, sans-serif"
                  >
                    {point.label}
                  </text>
                )}

                {/* Transparent wider hover catch area */}
                <rect
                  x={x - (chartWidth / (trendPoints.length || 1)) / 2}
                  y={paddingTop}
                  width={Math.max(15, chartWidth / (trendPoints.length || 1))}
                  height={chartHeight}
                  fill="transparent"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

