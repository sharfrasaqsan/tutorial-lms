import { Card } from "@/components/ui";
import type {
  StudentMarkListItem,
  StudentTrendComparisonItem,
} from "@/lib/student/dashboard-queries";

function ClassAverageComparisonChart({
  trendPoints,
}: {
  trendPoints: StudentTrendComparisonItem[];
}) {
  if (trendPoints.length < 2) return null;

  const width = 680;
  const height = 210;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const coords = trendPoints.map((pt, idx) => {
    const x =
      trendPoints.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (idx / (trendPoints.length - 1)) * plotWidth;
    const studentY =
      padTop +
      ((100 - Math.max(0, Math.min(100, pt.studentPercent))) / 100) * plotHeight;
    const avgY =
      padTop +
      ((100 - Math.max(0, Math.min(100, pt.classAvgPercent))) / 100) *
        plotHeight;
    return { x, studentY, avgY, pt };
  });

  const studentLine = coords
    .map((c) => `${c.x.toFixed(1)},${c.studentY.toFixed(1)}`)
    .join(" ");
  const avgLine = coords
    .map((c) => `${c.x.toFixed(1)},${c.avgY.toFixed(1)}`)
    .join(" ");

  return (
    <div className="flex flex-col gap-6">
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">
          Your trend vs class average
        </h2>
        <div className="flex items-center gap-4 text-xs font-medium text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-accent" />
            Your score
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-teal" />
            Class average
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Your online exam trend vs class average across ${trendPoints.length} exams`}
          className="h-auto w-full min-w-[340px]"
        >
          {[0, 50, 100].map((tick) => {
            const y = padTop + ((100 - tick) / 100) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#DDE1E8"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#566274"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="#1F6F78"
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={avgLine}
          />
          <polyline
            fill="none"
            stroke="#C23B1E"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={studentLine}
          />

          {coords.map(({ x, studentY, avgY, pt }) => (
            <g key={pt.examId}>
              <circle
                cx={x}
                cy={avgY}
                r="3.5"
                fill="#1F6F78"
                stroke="#FFFFFF"
                strokeWidth="1.2"
              >
                <title>{`${pt.title} — Class average: ${pt.classAvgPercent.toFixed(1)}%`}</title>
              </circle>
              <circle
                cx={x}
                cy={studentY}
                r="4.5"
                fill="#C23B1E"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              >
                <title>{`${pt.title} — Your score: ${pt.studentPercent.toFixed(1)}%`}</title>
              </circle>
            </g>
          ))}

          <text
            x={padLeft}
            y={height - 10}
            textAnchor="start"
            fontSize="11"
            fill="#566274"
          >
            {trendPoints[0]?.shortDateLabel}
          </text>
          <text
            x={width - padRight}
            y={height - 10}
            textAnchor="end"
            fontSize="11"
            fill="#566274"
          >
            {trendPoints[trendPoints.length - 1]?.shortDateLabel}
          </text>
        </svg>
      </div>
    </Card>
    <ClassAverageComparisonChart trendPoints={trendPoints} />
    </div>
  );
}

export function MarksProgressChart({
  marks,
  trendPoints = [],
}: {
  marks: StudentMarkListItem[];
  trendPoints?: StudentTrendComparisonItem[];
}) {
  const scoredMarks = marks.filter(
    (m): m is StudentMarkListItem & { percentage: number } =>
      !m.isAbsent && m.percentage !== null
  );

  if (scoredMarks.length < 2) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-ink">Score progress</h2>
        <p className="mt-1.5 text-sm text-muted">
          At least 2 exam results are needed to display your score trend over
          time.
        </p>
      </Card>
    );
  }

  // Chronological order (oldest -> newest) left-to-right
  const chronological = [...scoredMarks].sort(
    (a, b) => a.sortDateMs - b.sortDateMs
  );

  const width = 680;
  const height = 220;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const yTicks = [0, 50, 100];

  const points = chronological.map((item, idx) => {
    const x =
      chronological.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (idx / (chronological.length - 1)) * plotWidth;
    const clampedScore = Math.max(0, Math.min(100, item.percentage));
    const y = padTop + ((100 - clampedScore) / 100) * plotHeight;
    return { x, y, item };
  });

  const polylinePoints = points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  const firstItem = chronological[0];
  const lastItem = chronological[chronological.length - 1];
  if (!firstItem || !lastItem) return null;

  return (
    <div className="flex flex-col gap-6">
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">Score progress</h2>
        <span className="text-xs font-medium text-muted">
          {chronological.length} results (out of 100)
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Score progress chart across ${chronological.length} exams`}
          className="h-auto w-full min-w-[340px]"
        >
          {yTicks.map((tick) => {
            const y = padTop + ((100 - tick) / 100) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#DDE1E8"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#566274"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="#C23B1E"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePoints}
          />

          {points.map(({ x, y, item }) => (
            <g key={item.id}>
              <circle
                cx={x}
                cy={y}
                r="4.5"
                fill="#C23B1E"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              >
                <title>
                  {item.title} ({item.shortDateLabel}): {item.percentageLabel} /
                  100
                </title>
              </circle>
            </g>
          ))}

          <text
            x={padLeft}
            y={height - 10}
            textAnchor="start"
            fontSize="11"
            fill="#566274"
          >
            {firstItem.shortDateLabel}
          </text>
          <text
            x={width - padRight}
            y={height - 10}
            textAnchor="end"
            fontSize="11"
            fill="#566274"
          >
            {lastItem.shortDateLabel}
          </text>
        </svg>
      </div>
    </Card>
    <ClassAverageComparisonChart trendPoints={trendPoints} />
    </div>
  );
}
