import { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { TestResult } from '../../types/result';
import { formatDate } from '../../utils/formatters';

interface PatientTrendChartProps {
  results: TestResult[];
  parameter: string;
}

export const PatientTrendChart = ({ results, parameter }: PatientTrendChartProps) => {
  const chartData = useMemo(() => {
    // Filter results for the specific parameter and sort chronologically
    return results
      .filter((r) => r.test_parameter === parameter && r.measured_date)
      .sort((a, b) => (a.measured_date || 0) - (b.measured_date || 0))
      .map((r) => ({
        date: formatDate(r.measured_date || 0),
        value: parseFloat(r.value || '0'),
        rawDate: r.measured_date,
        unit: r.unit,
        refLow: r.reference_low,
        refHigh: r.reference_high,
      }));
  }, [results, parameter]);

  if (chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 bg-slate-50 rounded-xl border border-dashed border-slate-300">
        <p className="text-slate-500 font-medium text-xs">No trend data available for {parameter}</p>
      </div>
    );
  }

  // Use the reference range from the most recent result if available
  const latestData = chartData[chartData.length - 1];
  const refLow = latestData.refLow;
  const refHigh = latestData.refHigh;

  return (
    <div className="w-full mt-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shadow-2xs"></span>
          {parameter} Trend ({latestData.unit})
        </h4>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-sky-700 font-mono text-xs font-bold border border-sky-100">
          {latestData.value} {latestData.unit}
        </span>
      </div>
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 10, right: 25, left: 0, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: '#64748B' }}
              tickMargin={8}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#64748B' }}
              domain={['auto', 'auto']}
              axisLine={{ stroke: '#E2E8F0' }}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: '10px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.08)',
                backgroundColor: '#FFFFFF',
                fontSize: '12px',
              }}
              labelStyle={{ fontWeight: 'bold', color: '#0F172A' }}
            />
            <Line
              type="monotone"
              dataKey="value"
              name={parameter}
              stroke="#0284C7"
              strokeWidth={3}
              activeDot={{ r: 7, fill: '#0284C7', stroke: '#FFFFFF', strokeWidth: 2 }}
              dot={{ r: 4, fill: '#0284C7', strokeWidth: 2 }}
            />
            {refLow !== undefined && (
              <Line
                type="step"
                dataKey="refLow"
                name="Ref Low"
                stroke="#F59E0B"
                strokeWidth={1.5}
                strokeDasharray="5 5"
                dot={false}
                activeDot={false}
              />
            )}
            {refHigh !== undefined && (
              <Line
                type="step"
                dataKey="refHigh"
                name="Ref High"
                stroke="#EF4444"
                strokeWidth={1.5}
                strokeDasharray="5 5"
                dot={false}
                activeDot={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* Colorful Interactive Legend */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-3.5 mt-3 border-t border-slate-100 text-xs font-medium">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-700 shadow-2xs">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-600 shadow-2xs"></span>
          <span>{parameter} ({latestData.unit})</span>
        </span>
        {refLow !== undefined && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 shadow-2xs">
            <span className="w-3.5 h-1 bg-amber-500 rounded-full"></span>
            <span>Ref Min: {refLow}</span>
          </span>
        )}
        {refHigh !== undefined && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 shadow-2xs">
            <span className="w-3.5 h-1 bg-rose-500 rounded-full"></span>
            <span>Ref Max: {refHigh}</span>
          </span>
        )}
      </div>
    </div>
  );
};
