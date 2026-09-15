import { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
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
        refHigh: r.reference_high
      }));
  }, [results, parameter]);

  if (chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 bg-gray-50 rounded border border-dashed border-gray-300">
        <p className="text-gray-500">No trend data available for {parameter}</p>
      </div>
    );
  }

  // Use the reference range from the most recent result if available
  const latestData = chartData[chartData.length - 1];
  const refLow = latestData.refLow;
  const refHigh = latestData.refHigh;

  return (
    <div className="h-72 w-full mt-4">
      <h4 className="text-sm font-semibold text-gray-700 mb-2">{parameter} Trend ({latestData.unit})</h4>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={chartData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis 
            dataKey="date" 
            tick={{ fontSize: 12, fill: '#6B7280' }}
            tickMargin={10}
          />
          <YAxis 
            tick={{ fontSize: 12, fill: '#6B7280' }}
            domain={['auto', 'auto']}
          />
          <Tooltip 
            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
            labelStyle={{ fontWeight: 'bold', color: '#374151' }}
          />
          <Legend wrapperStyle={{ paddingTop: '10px' }} />
          <Line
            type="monotone"
            dataKey="value"
            name={parameter}
            stroke="#3B82F6"
            strokeWidth={2}
            activeDot={{ r: 8 }}
            dot={{ r: 4, strokeWidth: 2 }}
          />
          {refLow !== undefined && refHigh !== undefined && (
            <>
              <Line
                type="step"
                dataKey="refLow"
                name="Ref Low"
                stroke="#9CA3AF"
                strokeDasharray="5 5"
                dot={false}
                activeDot={false}
              />
              <Line
                type="step"
                dataKey="refHigh"
                name="Ref High"
                stroke="#9CA3AF"
                strokeDasharray="5 5"
                dot={false}
                activeDot={false}
              />
            </>
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};
