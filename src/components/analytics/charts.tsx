"use client";

export interface ChartDatum {
  label: string;
  value: number;
}

export function SimpleLineChart({
  title,
  data,
  emptyLabel = "No time-series data for this period.",
}: {
  title: string;
  data: ChartDatum[];
  emptyLabel?: string;
}) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border bg-card/80 p-5">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-6 text-center text-xs text-muted-foreground">{emptyLabel}</p>
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const width = 560;
  const height = 160;
  const pad = 20;

  const points = data
    .map((d, idx) => {
      const x =
        data.length === 1
          ? width / 2
          : pad + (idx / (data.length - 1)) * (width - pad * 2);
      const y = height - pad - (d.value / maxVal) * (height - pad * 2);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div className="rounded-xl border bg-card/80 p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{title}</p>
        <span className="text-xs text-muted-foreground">Peak: {maxVal}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        className="mt-3 h-40 w-full overflow-visible"
      >
        <polyline
          fill="none"
          stroke="currentColor"
          className="text-blue-500"
          strokeWidth="2.5"
          points={points}
        />
        {data.map((d, idx) => {
          const x =
            data.length === 1
              ? width / 2
              : pad + (idx / (data.length - 1)) * (width - pad * 2);
          const y = height - pad - (d.value / maxVal) * (height - pad * 2);
          return (
            <circle key={d.label} cx={x} cy={y} r="3.5" className="fill-blue-400">
              <title>{`${d.label}: ${d.value}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function SimpleBarChart({
  title,
  data,
  emptyLabel = "No records for this breakdown.",
}: {
  title: string;
  data: ChartDatum[];
  emptyLabel?: string;
}) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border bg-card/80 p-5">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-6 text-center text-xs text-muted-foreground">{emptyLabel}</p>
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="rounded-xl border bg-card/80 p-5 space-y-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="space-y-2">
        {data.slice(0, 8).map((d) => {
          const pct = Math.round((d.value / maxVal) * 100);
          return (
            <div key={d.label} className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="truncate text-muted-foreground">{d.label}</span>
                <span className="font-medium">{d.value}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
