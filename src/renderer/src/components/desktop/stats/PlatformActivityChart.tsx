import { useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { usePlatformActivity } from "../../../hooks/useStats";
import LoadingSpinner from "../../shared/LoadingSpinner";
import ErrorState from "../../shared/ErrorState";
import { isoDaysAgo, formatDate } from "../../../utils/dateFormatters";

export default function PlatformActivityChart() {
  const { startDate, endDate } = useMemo(
    () => ({ startDate: isoDaysAgo(30), endDate: isoDaysAgo(0) }),
    [],
  );

  const { data, isLoading, isError, error, refetch } = usePlatformActivity(
    startDate,
    endDate,
    "day",
  );

  if (isLoading) return <LoadingSpinner />;
  if (isError)
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "Failed to load platform activity"}
        onRetry={() => refetch()}
      />
    );

  const points = data?.data ?? [];

  return (
    <section className="platform-activity-chart">
      <h2 className="chart-title">Platform Activity</h2>
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={points} margin={{ top: 16, right: 24, left: 0, bottom: 8 }}>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickFormatter={formatDate}
              stroke="var(--color-text-muted)"
              tick={{ fill: "var(--color-text-muted)", fontSize: 12 }}
            />
            <YAxis
              stroke="var(--color-text-muted)"
              tick={{ fill: "var(--color-text-muted)", fontSize: 12 }}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: 6,
                color: "var(--color-text)",
              }}
              labelFormatter={formatDate}
            />
            <Legend wrapperStyle={{ color: "var(--color-text)" }} />
            <Line
              type="monotone"
              dataKey="total_clicks"
              name="Clicks"
              stroke="var(--color-accent)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="total_views"
              name="Views"
              stroke="#22c55e"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <style>{`
        .platform-activity-chart {
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-lg);
          padding: var(--space-lg);
        }
        .chart-title {
          font-size: var(--text-h3);
          font-weight: var(--weight-semibold);
          color: var(--color-text);
          margin: 0 0 var(--space-md);
        }
        .chart-wrap {
          width: 100%;
        }
      `}</style>
    </section>
  );
}
