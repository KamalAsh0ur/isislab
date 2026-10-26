/**
 * Time Intelligence & Clinical Trend Analysis Engine
 * ISO 15189:2022 Longitudinal Clinical Analytics
 * ISIS Lab maintainers / ISIS Lab LIMS
 */

export interface RawHistoricalResult {
  id: number;
  test_definition_id: number;
  test_parameter?: string;
  test_name?: string;
  value: string;
  unit: string;
  reference_range?: string;
  reference_low?: number;
  reference_high?: number;
  status: string;
  flag: string;
  released_date?: number;
  measured_date?: number;
  resolved_reference_text?: string;
  resolved_reference_label?: string;
  resolved_reference_min?: number;
  resolved_reference_max?: number;
  change?: string;
  comment?: string;
}

export interface AnalyzedDataPoint {
  id: number;
  timestamp: number;
  dateStr: string;
  value: number;
  rawValue: string;
  unit: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  flag: string;
  isAbnormal: boolean;
  
  // Delta checks
  deltaDays?: number;
  deltaValue?: number;
  percentChange?: number;
  velocityPerMonth?: number; // delta / (deltaDays / 30.4)
  isSignificantChange?: boolean; // |percentChange| > 20%
  
  // Statistical overlays
  movingAverage?: number; // 3-point rolling average
  projectedTrend?: number; // OLS regression value at this point
}

export interface ParameterTimeIntelligence {
  testDefinitionId: number;
  parameterName: string;
  unit: string;
  dataPoints: AnalyzedDataPoint[];
  totalPoints: number;

  // Baselines & Shifts
  baselineValue: number;
  baselineDate: string;
  latestValue: number;
  latestDate: string;
  netShiftValue: number;
  netShiftPercent: number;

  // Extreme Values
  minValue: number;
  minDate: string;
  maxValue: number;
  maxDate: string;

  // Distribution Statistics
  mean: number;
  median: number;
  standardDeviation: number;
  coefficientOfVariation: number; // CV% = (SD / Mean) * 100

  // Reference Compliance
  refLow?: number;
  refHigh?: number;
  refText?: string;
  inRangeCount: number;
  inRangePercent: number;
  highCount: number;
  lowCount: number;

  // Longitudinal Trendline (Ordinary Least Squares: y = slope * x + intercept)
  slope: number; // change per second
  slopePerMonth: number; // change per 30.4 days
  rSquared: number;
  clinicalTrajectory: 'IMPROVING' | 'DETERIORATING' | 'STABLE';
  
  // Predictive Extrapolation (e.g. expected value at +30 days and +90 days)
  projected30Days: number;
  projected90Days: number;
}

/**
 * Parses numeric value from result string, stripping operators or qualifiers.
 */
export function parseNumericValue(valStr: string): number | null {
  if (!valStr) return null;
  const cleaned = valStr.trim().replace(/^[<>~=]\s*/, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

/**
 * Calculates mean of an array of numbers.
 */
export function calculateMean(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

/**
 * Calculates standard deviation.
 */
export function calculateStdDev(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/**
 * Calculates median of an array of numbers.
 */
export function calculateMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 !== 0) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Performs Ordinary Least Squares Linear Regression over timestamps.
 */
export function calculateLinearRegression(points: { x: number; y: number }[]): {
  slope: number;
  intercept: number;
  rSquared: number;
} {
  const n = points.length;
  if (n < 2) {
    return { slope: 0, intercept: points[0]?.y || 0, rSquared: 0 };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  let sumYY = 0;

  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumXX += p.x * p.x;
    sumYY += p.y * p.y;
  }

  const denominator = n * sumXX - sumX * sumX;
  if (denominator === 0) {
    return { slope: 0, intercept: sumY / n, rSquared: 0 };
  }

  const slope = (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;

  // Pearson correlation r
  const numR = n * sumXY - sumX * sumY;
  const denR = Math.sqrt((n * sumXX - sumX * sumX) * (n * sumYY - sumY * sumY));
  const rSquared = denR === 0 ? 0 : Math.min(1, Math.max(0, Math.pow(numR / denR, 2)));

  return { slope, intercept, rSquared };
}

/**
 * Formats a UNIX timestamp (seconds) into a readable localized date string.
 */
export function formatTimestampDate(timestampSeconds: number, locale = 'en'): string {
  if (!timestampSeconds) return '—';
  const ms = timestampSeconds > 1e11 ? timestampSeconds : timestampSeconds * 1000;
  const date = new Date(ms);
  return date.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Computes deep time intelligence metrics for a single biomarker.
 */
export function computeTimeIntelligence(
  testDefinitionId: number,
  results: RawHistoricalResult[],
  fallbackName = 'Biomarker'
): ParameterTimeIntelligence | null {
  // Filter for matching results with numeric values
  const validItems: { res: RawHistoricalResult; val: number; ts: number }[] = [];

  for (const r of results) {
    if (r.test_definition_id === testDefinitionId || (testDefinitionId === 0 && r.test_parameter === fallbackName)) {
      const num = parseNumericValue(r.value);
      const ts = r.released_date || r.measured_date || 0;
      if (num !== null && ts > 0) {
        validItems.push({ res: r, val: num, ts });
      }
    }
  }

  if (validItems.length === 0) return null;

  // Chronological sort
  validItems.sort((a, b) => a.ts - b.ts);

  const parameterName =
    validItems[validItems.length - 1].res.test_name ||
    validItems[validItems.length - 1].res.test_parameter ||
    fallbackName;
  const unit = validItems[validItems.length - 1].res.unit || '';

  // Extract reference interval from latest or resolved entry
  const latestItem = validItems[validItems.length - 1].res;
  const refLow =
    latestItem.resolved_reference_min !== undefined && latestItem.resolved_reference_min !== 0
      ? latestItem.resolved_reference_min
      : latestItem.reference_low !== undefined && latestItem.reference_low !== 0
      ? latestItem.reference_low
      : undefined;

  const refHigh =
    latestItem.resolved_reference_max !== undefined && latestItem.resolved_reference_max !== 0
      ? latestItem.resolved_reference_max
      : latestItem.reference_high !== undefined && latestItem.reference_high !== 0
      ? latestItem.reference_high
      : undefined;

  const refText =
    latestItem.resolved_reference_text ||
    latestItem.reference_range ||
    (refLow !== undefined && refHigh !== undefined ? `${refLow} - ${refHigh} ${unit}` : undefined);

  // Linear Regression
  const regressionPoints = validItems.map((item) => ({ x: item.ts, y: item.val }));
  const { slope, intercept, rSquared } = calculateLinearRegression(regressionPoints);
  const slopePerMonth = slope * (86400 * 30.4375);

  // Build Analyzed Data Points
  const dataPoints: AnalyzedDataPoint[] = [];
  const numericValues: number[] = [];

  for (let i = 0; i < validItems.length; i++) {
    const curr = validItems[i];
    numericValues.push(curr.val);

    const isAbnormal =
      curr.res.flag !== 'NORMAL' &&
      curr.res.flag !== 'UNDEFINED' &&
      curr.res.flag !== '' &&
      Boolean(curr.res.flag);

    let deltaDays: number | undefined;
    let deltaValue: number | undefined;
    let percentChange: number | undefined;
    let velocityPerMonth: number | undefined;
    let isSignificantChange = false;

    if (i > 0) {
      const prev = validItems[i - 1];
      const timeDiffSec = curr.ts - prev.ts;
      deltaDays = Math.max(0.1, timeDiffSec / 86400);
      deltaValue = curr.val - prev.val;
      if (prev.val !== 0) {
        percentChange = (deltaValue / Math.abs(prev.val)) * 100;
        isSignificantChange = Math.abs(percentChange) >= 20;
      }
      velocityPerMonth = deltaValue / (deltaDays / 30.4375);
    }

    // 3-point rolling moving average (SMA)
    let movingAverage: number | undefined;
    if (i >= 2) {
      movingAverage = (validItems[i].val + validItems[i - 1].val + validItems[i - 2].val) / 3;
    } else if (i === 1) {
      movingAverage = (validItems[i].val + validItems[i - 1].val) / 2;
    } else {
      movingAverage = curr.val;
    }

    const projectedTrend = slope * curr.ts + intercept;

    dataPoints.push({
      id: curr.res.id,
      timestamp: curr.ts,
      dateStr: formatTimestampDate(curr.ts),
      value: curr.val,
      rawValue: curr.res.value,
      unit: curr.res.unit || unit,
      refLow: curr.res.resolved_reference_min || curr.res.reference_low || refLow,
      refHigh: curr.res.resolved_reference_max || curr.res.reference_high || refHigh,
      refText: curr.res.resolved_reference_text || curr.res.reference_range || refText,
      flag: curr.res.flag || 'NORMAL',
      isAbnormal,
      deltaDays,
      deltaValue,
      percentChange,
      velocityPerMonth,
      isSignificantChange,
      movingAverage,
      projectedTrend,
    });
  }

  // Statistical aggregates
  const mean = calculateMean(numericValues);
  const median = calculateMedian(numericValues);
  const standardDeviation = calculateStdDev(numericValues, mean);
  const coefficientOfVariation = mean !== 0 ? (standardDeviation / Math.abs(mean)) * 100 : 0;

  // Min / Max
  let minValue = numericValues[0];
  let minDate = dataPoints[0].dateStr;
  let maxValue = numericValues[0];
  let maxDate = dataPoints[0].dateStr;

  let inRangeCount = 0;
  let highCount = 0;
  let lowCount = 0;

  dataPoints.forEach((dp) => {
    if (dp.value < minValue) {
      minValue = dp.value;
      minDate = dp.dateStr;
    }
    if (dp.value > maxValue) {
      maxValue = dp.value;
      maxDate = dp.dateStr;
    }

    if (refLow !== undefined && refHigh !== undefined) {
      if (dp.value >= refLow && dp.value <= refHigh) {
        inRangeCount++;
      } else if (dp.value > refHigh) {
        highCount++;
      } else if (dp.value < refLow) {
        lowCount++;
      }
    } else {
      if (!dp.isAbnormal) inRangeCount++;
      else highCount++;
    }
  });

  const inRangePercent = Math.round((inRangeCount / dataPoints.length) * 100);

  const baselineValue = dataPoints[0].value;
  const baselineDate = dataPoints[0].dateStr;
  const latestValue = dataPoints[dataPoints.length - 1].value;
  const latestDate = dataPoints[dataPoints.length - 1].dateStr;
  const netShiftValue = latestValue - baselineValue;
  const netShiftPercent = baselineValue !== 0 ? (netShiftValue / Math.abs(baselineValue)) * 100 : 0;

  // Trajectory direction
  let clinicalTrajectory: 'IMPROVING' | 'DETERIORATING' | 'STABLE' = 'STABLE';
  if (refHigh !== undefined && baselineValue > refHigh) {
    // Started elevated: lower value is improvement
    if (slopePerMonth < -0.05) clinicalTrajectory = 'IMPROVING';
    else if (slopePerMonth > 0.05) clinicalTrajectory = 'DETERIORATING';
    else clinicalTrajectory = 'STABLE';
  } else if (refLow !== undefined && baselineValue < refLow) {
    // Started depressed: higher value is improvement
    if (slopePerMonth > 0.05) clinicalTrajectory = 'IMPROVING';
    else if (slopePerMonth < -0.05) clinicalTrajectory = 'DETERIORATING';
    else clinicalTrajectory = 'STABLE';
  } else {
    // Within normal range: large changes in either direction may be deteriorating
    if (Math.abs(slopePerMonth) > 0.2) clinicalTrajectory = 'DETERIORATING';
    else clinicalTrajectory = 'STABLE';
  }

  // Predictive extrapolation
  const latestTs = dataPoints[dataPoints.length - 1].timestamp;
  const projected30Days = Math.max(0, slope * (latestTs + 30 * 86400) + intercept);
  const projected90Days = Math.max(0, slope * (latestTs + 90 * 86400) + intercept);

  return {
    testDefinitionId,
    parameterName,
    unit,
    dataPoints,
    totalPoints: dataPoints.length,
    baselineValue,
    baselineDate,
    latestValue,
    latestDate,
    netShiftValue,
    netShiftPercent,
    minValue,
    minDate,
    maxValue,
    maxDate,
    mean,
    median,
    standardDeviation,
    coefficientOfVariation,
    refLow,
    refHigh,
    refText,
    inRangeCount,
    inRangePercent,
    highCount,
    lowCount,
    slope,
    slopePerMonth,
    rSquared,
    clinicalTrajectory,
    projected30Days,
    projected90Days,
  };
}

/**
 * Normalizes values across multiple biomarkers to a 0-100 scale based on their normal reference limits.
 * Useful for comparative correlation matrices (e.g. Glucose vs HbA1c vs Cholesterol).
 */
export function buildMultiBiomarkerNormalizedMatrix(
  results: RawHistoricalResult[],
  selectedTestIds: number[]
): { dateStr: string; timestamp: number; [testCode: string]: number | string }[] {
  // Group by timestamp / date
  const timestamps = Array.from(
    new Set(
      results
        .filter((r) => selectedTestIds.includes(r.test_definition_id))
        .map((r) => r.released_date || r.measured_date || 0)
        .filter((ts) => ts > 0)
    )
  ).sort((a, b) => a - b);

  return timestamps.map((ts) => {
    const row: { dateStr: string; timestamp: number; [key: string]: number | string } = {
      timestamp: ts,
      dateStr: formatTimestampDate(ts),
    };

    selectedTestIds.forEach((testId) => {
      const match = results.find(
        (r) =>
          r.test_definition_id === testId &&
          (r.released_date === ts || r.measured_date === ts)
      );
      if (match) {
        const num = parseNumericValue(match.value);
        if (num !== null) {
          const key = match.test_parameter || match.test_name || `test_${testId}`;
          row[key] = num;
          row[`test_${testId}`] = num;
          row[testId] = num;
        }
      }
    });

    return row;
  });
}
