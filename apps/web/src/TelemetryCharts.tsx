import React, { useState } from 'react';

export interface SeriesPoint {
  label: string;
  value: number;
  secondary?: number;
}

export function TimeSeriesChart(props: {
  title: string;
  subtitle: string;
  unit: string;
  data: SeriesPoint[];
  quotaLine?: number;
  primaryLabel: string;
  secondaryLabel?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 520;
  const height = 170;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    props.quotaLine ?? 0,
    ...props.data.map((d) => Math.max(d.value, d.secondary ?? 0)),
    10,
  );
  const yMax = Math.ceil(maxVal * 1.15);

  const toX = (i: number) =>
    padL + (props.data.length <= 1 ? 0 : (i / (props.data.length - 1)) * plotW);
  const toY = (v: number) => padT + plotH - (v / yMax) * plotH;

  const primaryPoints = props.data.map((d, i) => `${toX(i)},${toY(d.value)}`).join(' ');
  const areaPoints = `${padL},${padT + plotH} ${primaryPoints} ${toX(props.data.length - 1)},${padT + plotH}`;
  const secondaryPoints = props.data[0]?.secondary !== undefined
    ? props.data.map((d, i) => `${toX(i)},${toY(d.secondary ?? 0)}`).join(' ')
    : null;

  const activePoint = hoverIdx !== null ? props.data[hoverIdx] : props.data[props.data.length - 1];

  return (
    <div className="panel" style={{ marginBottom: 0 }}>
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{props.title}</h3>
          <span style={{ fontSize: 10, color: 'var(--muted)' }}>{props.subtitle}</span>
        </div>
        {activePoint && (
          <div className="chart-tooltip">
            [{activePoint.label}] {props.primaryLabel}: {activePoint.value}
            {props.unit}
            {activePoint.secondary !== undefined && props.secondaryLabel
              ? ` // ${props.secondaryLabel}: ${activePoint.secondary}${props.unit}`
              : ''}
          </div>
        )}
      </div>
      <div className="panel-body" style={{ padding: '12px 14px' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 0.5, 1].map((ratio) => {
            const y = padT + plotH * (1 - ratio);
            const val = Math.round(yMax * ratio);
            return (
              <g key={ratio}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border)" strokeWidth="1" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fill="var(--muted)" fontSize="9">
                  {val}
                </text>
              </g>
            );
          })}

          {props.quotaLine !== undefined && (
            <line
              x1={padL}
              y1={toY(props.quotaLine)}
              x2={width - padR}
              y2={toY(props.quotaLine)}
              stroke="var(--warn)"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
          )}

          <polygon points={areaPoints} fill="var(--chart-area)" />
          <polyline fill="none" stroke="var(--text)" strokeWidth="1.5" points={primaryPoints} />
          {secondaryPoints && (
            <polyline
              fill="none"
              stroke="var(--ok)"
              strokeWidth="1.5"
              strokeDasharray="3 2"
              points={secondaryPoints}
            />
          )}

          {props.data.map((d, i) => (
            <g key={d.label}>
              {(i === 0 || i === Math.floor(props.data.length / 2) || i === props.data.length - 1) && (
                <text x={toX(i)} y={height - 6} textAnchor="middle" fill="var(--muted)" fontSize="9">
                  {d.label}
                </text>
              )}
              <rect
                x={toX(i) - plotW / props.data.length / 2}
                y={padT}
                width={plotW / props.data.length}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
              {hoverIdx === i && (
                <circle cx={toX(i)} cy={toY(d.value)} r="3" fill="var(--text)" />
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export function BarSeriesChart(props: {
  title: string;
  subtitle: string;
  unit: string;
  data: { label: string; value: number; status?: 'ok' | 'err' }[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 520;
  const height = 170;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(...props.data.map((d) => d.value), 10);
  const yMax = Math.ceil(maxVal * 1.15);
  const barStep = plotW / Math.max(props.data.length, 1);
  const barW = Math.max(6, barStep * 0.58);

  const active = hoverIdx !== null ? props.data[hoverIdx] : props.data[props.data.length - 1];

  return (
    <div className="panel" style={{ marginBottom: 0 }}>
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{props.title}</h3>
          <span style={{ fontSize: 10, color: 'var(--muted)' }}>{props.subtitle}</span>
        </div>
        {active && (
          <div className="chart-tooltip">
            [{active.label}] {active.value}
            {props.unit}
          </div>
        )}
      </div>
      <div className="panel-body" style={{ padding: '12px 14px' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 0.5, 1].map((ratio) => {
            const y = padT + plotH * (1 - ratio);
            return (
              <g key={ratio}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border)" strokeWidth="1" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fill="var(--muted)" fontSize="9">
                  {Math.round(yMax * ratio)}
                </text>
              </g>
            );
          })}
          {props.data.map((d, i) => {
            const h = (d.value / yMax) * plotH;
            const x = padL + i * barStep + (barStep - barW) / 2;
            const y = padT + plotH - h;
            const fill = d.status === 'err' ? 'var(--err)' : hoverIdx === i ? 'var(--text)' : 'var(--chart-bar)';
            return (
              <g
                key={d.label}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              >
                <rect x={x} y={y} width={barW} height={h} fill={fill} />
                {(i === 0 || i === Math.floor(props.data.length / 2) || i === props.data.length - 1) && (
                  <text x={x + barW / 2} y={height - 6} textAnchor="middle" fill="var(--muted)" fontSize="9">
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
