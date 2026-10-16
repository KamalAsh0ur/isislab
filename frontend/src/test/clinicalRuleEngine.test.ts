import { describe, it, expect } from 'vitest';
import { autoGenerateClinicalInterpretation } from '../utils/clinicalRuleEngine';

describe('Clinical Rule Engine for Automated Diagnostic Comments', () => {
  it('generates normal finding when all parameters are within reference range', () => {
    const results = [
      { test_parameter: 'GLUCOSE', value: '88', unit: 'mg/dL', flag: 'NORMAL' },
      { test_parameter: 'CREATININE', value: '0.9', unit: 'mg/dL', flag: 'NORMAL' },
      { test_parameter: 'POTASSIUM', value: '4.2', unit: 'mEq/L', flag: 'NORMAL' },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('NORMAL_FINDING');
    expect(interp.summary_en).toContain('All evaluated laboratory parameters fall within established biological reference intervals');
    expect(interp.summary_ar).toContain('جميع المؤشرات المخبرية التي تم قياسها تقع ضمن النطاقات المرجعية');
  });

  it('triggers critical alert on critical troponin elevation', () => {
    const results = [
      { test_parameter: 'TROPONIN_I', value: '0.25', unit: 'ng/mL', flag: 'CRITICAL', reference_high: 0.04 },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('CRITICAL_ALERT');
    expect(interp.summary_en).toContain('Critical elevation of cardiac troponin');
    expect(interp.summary_ar).toContain('ارتفاع حرج في إنزيم التروبونين القلبي');
    expect(interp.detected_patterns[0].severity).toBe('critical');
  });

  it('detects severe hyperglycemia and diabetic risk on HbA1c > 9.0%', () => {
    const results = [
      { test_parameter: 'HBA1C', value: '9.4', unit: '%', flag: 'HIGH' },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('CRITICAL_ALERT');
    expect(interp.summary_en).toContain('Markedly elevated glycated hemoglobin');
    expect(interp.summary_ar).toContain('فرط سكر الدم الشديد');
    expect(interp.recommendations_en).toContain('insulin initiation');
  });

  it('detects mixed atherogenic dyslipidemia on elevated LDL and Triglycerides', () => {
    const results = [
      { test_parameter: 'LDL', value: '165', unit: 'mg/dL', flag: 'HIGH' },
      { test_parameter: 'TRIGLYCERIDES', value: '230', unit: 'mg/dL', flag: 'HIGH' },
      { test_parameter: 'HDL', value: '35', unit: 'mg/dL', flag: 'LOW' },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('DIAGNOSTIC_IMPRESSION');
    expect(interp.summary_en).toContain('Mixed atherogenic dyslipidemia pattern');
    expect(interp.summary_ar).toContain('اضطراب الدهون المختلط');
  });

  it('detects microcytic hypochromic anemia when Hemoglobin and MCV are low', () => {
    const results = [
      { test_parameter: 'HGB', value: '9.1', unit: 'g/dL', flag: 'LOW' },
      { test_parameter: 'MCV', value: '71', unit: 'fL', flag: 'LOW' },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('DIAGNOSTIC_IMPRESSION');
    expect(interp.summary_en).toContain('Microcytic hypochromic anemia');
    expect(interp.summary_ar).toContain('فقر دم صغير الكريات ناقص الصباغ');
    expect(interp.recommendations_ar).toContain('الفيريتين');
  });

  it('detects critical hyperkalemia with arrhythmia risk', () => {
    const results = [
      { test_parameter: 'POTASSIUM', value: '6.2', unit: 'mEq/L', flag: 'CRITICAL' },
    ];
    const interp = autoGenerateClinicalInterpretation(results);
    expect(interp.category).toBe('CRITICAL_ALERT');
    expect(interp.summary_en).toContain('True hyperkalemia predisposes to lethal cardiac');
    expect(interp.recommendations_en).toContain('calcium gluconate');
  });
});
