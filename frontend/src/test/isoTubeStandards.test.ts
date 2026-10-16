import { describe, it, expect } from 'vitest';
import { getMandatoryTubeForTest, validateTubeCompliance } from '../utils/isoTubeStandards';

describe('ISO 6710 / ISO 15189 Strict Specimen Tube Standards', () => {
  it('strictly mandates purple/lavender tube for CBC and hematology tests (non-negotiable)', () => {
    const cbcRule = getMandatoryTubeForTest('Complete Blood Picture (CBC)');
    expect(cbcRule.isStrict).toBe(true);
    expect(cbcRule.tube.id).toBe('lavender');
    expect(cbcRule.tube.color).toBe('#9333ea');
    expect(cbcRule.tube.additive).toContain('EDTA');
    expect(cbcRule.reasonEn).toContain('Non-negotiable');

    // Validation passes for lavender
    const validCheck = validateTubeCompliance('CBC', 'lavender');
    expect(validCheck.isCompliant).toBe(true);

    // Validation strictly fails for red or green or blue
    const invalidCheck = validateTubeCompliance('CBC', 'red');
    expect(invalidCheck.isCompliant).toBe(false);
    expect(invalidCheck.warningMessageEn).toContain('NON-NEGOTIABLE ISO 6710 SPECIMEN ERROR');
  });

  it('strictly mandates light blue tube for Coagulation and INR tests (non-negotiable)', () => {
    const coagRule = getMandatoryTubeForTest('Prothrombin Time (PT/INR)');
    expect(coagRule.isStrict).toBe(true);
    expect(coagRule.tube.id).toBe('light_blue');
    expect(coagRule.tube.color).toBe('#38bdf8');
    expect(coagRule.tube.additive).toContain('Sodium Citrate');

    const check = validateTubeCompliance('INR', 'light_blue');
    expect(check.isCompliant).toBe(true);

    const fail = validateTubeCompliance('INR', 'lavender');
    expect(fail.isCompliant).toBe(false);
  });

  it('strictly mandates sterile stool container for Stool Analysis', () => {
    const stoolRule = getMandatoryTubeForTest('Stool Analysis & Occult Blood');
    expect(stoolRule.isStrict).toBe(true);
    expect(stoolRule.tube.id).toBe('stool_container');

    const check = validateTubeCompliance('Stool Analysis', 'stool_container');
    expect(check.isCompliant).toBe(true);
  });

  it('strictly mandates sterile urine cup for Urine Analysis', () => {
    const urineRule = getMandatoryTubeForTest('Urine Analysis & Microscopy');
    expect(urineRule.isStrict).toBe(true);
    expect(urineRule.tube.id).toBe('urine_container');

    const check = validateTubeCompliance('Urine Analysis', 'urine_container');
    expect(check.isCompliant).toBe(true);
  });

  it('mandates gold or red tube for clinical chemistry and lipid profiles', () => {
    const chemRule = getMandatoryTubeForTest('Liver Function Profile & Enzymes');
    expect(chemRule.tube.id).toBe('gold');
    expect(chemRule.allowedAlternatives).toContain('red');

    expect(validateTubeCompliance('Liver Function', 'gold').isCompliant).toBe(true);
    expect(validateTubeCompliance('Liver Function', 'red').isCompliant).toBe(true);
  });

  it('mandates gray tube for Glucose / GTT / Lactate', () => {
    const glucoseRule = getMandatoryTubeForTest('Fasting Blood Glucose');
    expect(glucoseRule.tube.id).toBe('gray');
    expect(glucoseRule.tube.additive).toContain('Fluoride');
  });
});
