import { describe, it, expect } from 'vitest';
import {
  parseNumericValue,
  calculateMean,
  calculateStdDev,
  calculateMedian,
  calculateLinearRegression,
  computeTimeIntelligence,
  buildMultiBiomarkerNormalizedMatrix,
  RawHistoricalResult,
} from '../utils/timeIntelligence';

describe('Time Intelligence & Analytical Engine', () => {
  describe('Mathematical primitives', () => {
    it('parses numeric values correctly with qualifiers', () => {
      expect(parseNumericValue('125.4')).toBe(125.4);
      expect(parseNumericValue('> 200')).toBe(200);
      expect(parseNumericValue('<0.05')).toBe(0.05);
      expect(parseNumericValue('~ 7.2')).toBe(7.2);
      expect(parseNumericValue('NEGATIVE')).toBeNull();
      expect(parseNumericValue('')).toBeNull();
    });

    it('calculates mean, standard deviation, and median accurately', () => {
      const numbers = [10, 20, 30, 40, 50];
      const mean = calculateMean(numbers);
      expect(mean).toBe(30);

      const median = calculateMedian(numbers);
      expect(median).toBe(30);

      const stdDev = calculateStdDev(numbers, mean);
      expect(stdDev).toBeCloseTo(15.811, 2);

      // Even count median
      expect(calculateMedian([10, 20, 30, 40])).toBe(25);
    });

    it('computes linear regression slope and R² fit', () => {
      // Perfect line: y = 2x + 1
      const points = [
        { x: 1, y: 3 },
        { x: 2, y: 5 },
        { x: 3, y: 7 },
        { x: 4, y: 9 },
      ];
      const { slope, intercept, rSquared } = calculateLinearRegression(points);
      expect(slope).toBeCloseTo(2, 4);
      expect(intercept).toBeCloseTo(1, 4);
      expect(rSquared).toBeCloseTo(1, 4);
    });
  });

  describe('computeTimeIntelligence', () => {
    const mockResults: RawHistoricalResult[] = [
      {
        id: 1,
        test_definition_id: 26,
        test_parameter: 'HbA1c',
        value: '9.6',
        unit: '%',
        status: 'FINAL',
        flag: 'HIGH',
        reference_low: 4.0,
        reference_high: 5.6,
        reference_range: '4.0 - 5.6 %',
        released_date: 1700000000,
      },
      {
        id: 2,
        test_definition_id: 26,
        test_parameter: 'HbA1c',
        value: '8.4',
        unit: '%',
        status: 'FINAL',
        flag: 'HIGH',
        reference_low: 4.0,
        reference_high: 5.6,
        reference_range: '4.0 - 5.6 %',
        released_date: 1705000000,
      },
      {
        id: 3,
        test_definition_id: 26,
        test_parameter: 'HbA1c',
        value: '7.2',
        unit: '%',
        status: 'FINAL',
        flag: 'HIGH',
        reference_low: 4.0,
        reference_high: 5.6,
        reference_range: '4.0 - 5.6 %',
        released_date: 1710000000,
      },
      {
        id: 4,
        test_definition_id: 26,
        test_parameter: 'HbA1c',
        value: '6.4',
        unit: '%',
        status: 'FINAL',
        flag: 'NORMAL',
        reference_low: 4.0,
        reference_high: 5.6,
        reference_range: '4.0 - 5.6 %',
        released_date: 1715000000,
      },
    ];

    it('derives baseline, latest, net shift, and velocity', () => {
      const intel = computeTimeIntelligence(26, mockResults, 'HbA1c');
      expect(intel).not.toBeNull();
      if (!intel) return;

      expect(intel.baselineValue).toBe(9.6);
      expect(intel.latestValue).toBe(6.4);
      expect(intel.netShiftValue).toBeCloseTo(-3.2, 2);
      expect(intel.netShiftPercent).toBeCloseTo(-33.33, 1);
      expect(intel.totalPoints).toBe(4);
      expect(intel.minValue).toBe(6.4);
      expect(intel.maxValue).toBe(9.6);
      expect(intel.mean).toBeCloseTo(7.9, 1);
      expect(intel.clinicalTrajectory).toBe('IMPROVING');
      expect(intel.dataPoints.length).toBe(4);
      expect(intel.dataPoints[3].movingAverage).toBeDefined();
    });

    it('builds multi-biomarker matrix across distinct timestamps', () => {
      const multiResults: RawHistoricalResult[] = [
        ...mockResults,
        {
          id: 5,
          test_definition_id: 22,
          test_parameter: 'FBS',
          value: '180.0',
          unit: 'mg/dL',
          status: 'FINAL',
          flag: 'HIGH',
          released_date: 1700000000,
        },
        {
          id: 6,
          test_definition_id: 22,
          test_parameter: 'FBS',
          value: '120.0',
          unit: 'mg/dL',
          status: 'FINAL',
          flag: 'HIGH',
          released_date: 1715000000,
        },
      ];

      const matrix = buildMultiBiomarkerNormalizedMatrix(multiResults, [26, 22]);
      expect(matrix.length).toBe(4);
      expect(matrix[0].HbA1c).toBe(9.6);
      expect(matrix[0].FBS).toBe(180.0);
      expect(matrix[3].HbA1c).toBe(6.4);
      expect(matrix[3].FBS).toBe(120.0);
    });
  });
});
