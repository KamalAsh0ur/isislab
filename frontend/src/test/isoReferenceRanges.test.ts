import { describe, it, expect } from 'vitest';
import {
  normalizeSex,
  calculatePatientAgeYears,
  getDemographicDescription,
  getIsoCbcParams,
  getIsoCbcDiff,
  getIsoCoagDefaults,
  getIsoChemistryPresets,
  getIsoMicroscopyDefaults,
  matchIsoReferenceForTest,
} from '../utils/isoReferenceRanges';

describe('ISO 15189 Reference Ranges Engine', () => {
  it('correctly normalizes biological sex from multiple formats', () => {
    expect(normalizeSex('Male')).toBe('MALE');
    expect(normalizeSex('M')).toBe('MALE');
    expect(normalizeSex('ذكر')).toBe('MALE');
    expect(normalizeSex('Female')).toBe('FEMALE');
    expect(normalizeSex('F')).toBe('FEMALE');
    expect(normalizeSex('أنثى')).toBe('FEMALE');
    expect(normalizeSex(null)).toBe('UNKNOWN');
    expect(normalizeSex('')).toBe('UNKNOWN');
  });

  it('calculates age in years accurately from date of birth or fallback', () => {
    expect(calculatePatientAgeYears(undefined, 35)).toBe(35);
    expect(calculatePatientAgeYears('1990-05-15')).toBeGreaterThanOrEqual(30);
    expect(calculatePatientAgeYears(null, null)).toBeNull();
  });

  it('generates distinct adult male vs adult female CBC reference intervals', () => {
    const maleCbc = getIsoCbcParams({ sex: 'Male', ageYears: 32 });
    const femaleCbc = getIsoCbcParams({ sex: 'Female', ageYears: 28 });

    // Adult Male Hb: 13.5 - 17.5 g/dL
    expect(maleCbc.hb.low).toBe(13.5);
    expect(maleCbc.hb.high).toBe(17.5);
    expect(maleCbc.hb.ref).toBe('13.5 - 17.5');

    // Adult Female Hb: 12.0 - 15.5 g/dL
    expect(femaleCbc.hb.low).toBe(12.0);
    expect(femaleCbc.hb.high).toBe(15.5);
    expect(femaleCbc.hb.ref).toBe('12.0 - 15.5');

    // RBC differences
    expect(maleCbc.rbc.low).toBe(4.5);
    expect(maleCbc.rbc.high).toBe(5.9);
    expect(femaleCbc.rbc.low).toBe(3.8);
    expect(femaleCbc.rbc.high).toBe(5.2);
  });

  it('generates pediatric CBC reference intervals for children', () => {
    const childCbc = getIsoCbcParams({ sex: 'Male', ageYears: 6 });

    expect(childCbc.hb.low).toBe(11.5);
    expect(childCbc.hb.high).toBe(14.5);
    expect(childCbc.tlc.low).toBe(5.0);
    expect(childCbc.tlc.high).toBe(14.5);
  });

  it('adapts differential white cell counts for pediatric lymphocyte predominance', () => {
    const adultDiff = getIsoCbcDiff({ sex: 'Female', ageYears: 40 });
    const childDiff = getIsoCbcDiff({ sex: 'Male', ageYears: 4 });

    // Adults: Neutrophils predominant (40-75%), Lymphocytes (18-44%)
    expect(adultDiff.neutrophils.low).toBe(40);
    expect(adultDiff.lymphocytes.low).toBe(18);

    // Pediatric (<10y): Lymphocytes physiological predominance (30-60%)
    expect(childDiff.lymphocytes.low).toBe(30);
    expect(childDiff.lymphocytes.high).toBe(60);
  });

  it('generates gender-differentiated Clinical Chemistry presets (Creatinine, Uric Acid, Ferritin, ALT, AST)', () => {
    const malePresets = getIsoChemistryPresets({ sex: 'Male', ageYears: 45 });
    const femalePresets = getIsoChemistryPresets({ sex: 'Female', ageYears: 42 });

    const maleCreat = malePresets.find((p) => p.name === 'Serum Creatinine');
    const femaleCreat = femalePresets.find((p) => p.name === 'Serum Creatinine');
    expect(maleCreat?.ref).toBe('0.7 - 1.3 mg/dL');
    expect(femaleCreat?.ref).toBe('0.5 - 1.1 mg/dL');

    const maleUric = malePresets.find((p) => p.name === 'Serum Uric Acid');
    const femaleUric = femalePresets.find((p) => p.name === 'Serum Uric Acid');
    expect(maleUric?.ref).toBe('3.5 - 7.2 mg/dL');
    expect(femaleUric?.ref).toBe('2.6 - 6.0 mg/dL');

    const maleFerr = malePresets.find((p) => p.name === 'Serum Ferritin');
    const femaleFerr = femalePresets.find((p) => p.name === 'Serum Ferritin');
    expect(maleFerr?.ref).toBe('30 - 400 ng/mL');
    expect(femaleFerr?.ref).toBe('15 - 150 ng/mL');
  });

  it('initializes editable coagulation and microscopy templates with ISO standards', () => {
    const coag = getIsoCoagDefaults();
    expect(coag.refPt).toBe('11.0 - 13.5 Sec');
    expect(coag.refInr).toContain('0.8 - 1.2');

    const stool = getIsoMicroscopyDefaults('Stool Analysis');
    expect(stool.refPusCells).toBe('0 - 5 /HPF');
    expect(stool.refRbcs).toBe('0 - 5 /HPF');
    expect(stool.refConsistency).toBe('Formed / Soft');

    const urine = getIsoMicroscopyDefaults('Urine Analysis');
    expect(urine.refColour).toBe('Pale Yellow / Amber');
    expect(urine.refReaction).toBe('5.0 - 7.5');
  });

  it('finds test matching reference interval dynamically', () => {
    const match = matchIsoReferenceForTest('Serum Creatinine', { sex: 'Female', ageYears: 30 });
    expect(match).not.toBeNull();
    expect(match?.ref).toBe('0.5 - 1.1 mg/dL');
    expect(match?.standard).toBe('ISO 15189 / CLSI C28-A3c');
  });
});
