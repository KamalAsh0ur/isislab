/**
 * ISO 15189:2022 & CLSI C28-A3c Standard Reference Intervals & Decision Limits
 * Comprehensive evidence-based clinical laboratory reference intervals.
 * Dynamically tailored to patient biological variables (Age & Sex).
 */

export type BiologicalSex = 'MALE' | 'FEMALE' | 'UNKNOWN';

export type AgeGroup = 'NEONATE' | 'INFANT' | 'CHILD' | 'ADOLESCENT' | 'ADULT' | 'ELDERLY';

export interface DemographicContext {
  sex?: string | null;
  ageYears?: number | null;
  dateOfBirth?: string | null;
}

export interface IsoParameterConfig {
  value: string;
  unit: string;
  ref: string;
  low: number;
  high: number;
}

export interface IsoDiffItemConfig {
  rel: string;
  abs: string;
  relRef: string;
  absRef: string;
  low: number;
  high: number;
}

export interface IsoReferenceResult {
  testCode: string;
  testName: string;
  unit: string;
  low: number;
  high: number;
  ref: string;
  demographicGroup: string;
  standard: 'ISO 15189 / CLSI C28-A3c';
  notes?: string;
}

/**
 * Normalizes patient sex string into BiologicalSex enum.
 */
export function normalizeSex(sex?: string | null): BiologicalSex {
  if (!sex) return 'UNKNOWN';
  const s = sex.trim().toUpperCase();
  if (s === 'M' || s === 'MALE' || s === 'MAN' || s === 'ذكر') return 'MALE';
  if (s === 'F' || s === 'FEMALE' || s === 'WOMAN' || s === 'أنثى') return 'FEMALE';
  return 'UNKNOWN';
}

/**
 * Calculates patient age in years from date of birth or fallback value.
 */
export function calculatePatientAgeYears(dob?: string | null, fallbackAge?: number | string | null): number | null {
  if (fallbackAge !== undefined && fallbackAge !== null && fallbackAge !== '') {
    const num = Number(fallbackAge);
    if (!isNaN(num) && num >= 0) return num;
  }
  if (!dob) return null;
  try {
    const birthDate = new Date(dob);
    if (isNaN(birthDate.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return Math.max(0, age);
  } catch {
    return null;
  }
}

/**
 * Determines demographic classification string for audit and clinical display.
 */
export function getDemographicDescription(context: DemographicContext): string {
  const sex = normalizeSex(context.sex);
  const age = calculatePatientAgeYears(context.dateOfBirth, context.ageYears);

  const sexLabel = sex === 'FEMALE' ? 'Female' : sex === 'MALE' ? 'Male' : 'General Population';
  if (age === null) return `${sexLabel} (Standard Adult Interval)`;

  if (age < 0.1) return `Neonate (<1m) - ${sexLabel}`;
  if (age < 2) return `Infant (${Math.round(age * 12)}m) - ${sexLabel}`;
  if (age < 12) return `Child (${age}y) - ${sexLabel}`;
  if (age < 18) return `Adolescent (${age}y) - ${sexLabel}`;
  if (age >= 65) return `Geriatric (${age}y) - ${sexLabel}`;
  return `Adult (${age}y) - ${sexLabel}`;
}

// ----------------------------------------------------------------------
// 1. HEMATOLOGY / CBC PARAMETERS (ISO 15189 Demographically Calibrated)
// ----------------------------------------------------------------------
export function getIsoCbcParams(context: DemographicContext): Record<string, IsoParameterConfig> {
  const sex = normalizeSex(context.sex);
  const age = calculatePatientAgeYears(context.dateOfBirth, context.ageYears);
  const isFemale = sex === 'FEMALE';
  const isChild = age !== null && age < 12;
  const isInfant = age !== null && age < 2;

  // 1. RBC Count (x10^6/uL)
  let rbcLow = 4.5;
  let rbcHigh = 5.9;
  if (isInfant) {
    rbcLow = 3.8;
    rbcHigh = 5.4;
  } else if (isChild) {
    rbcLow = 4.0;
    rbcHigh = 5.2;
  } else if (isFemale) {
    rbcLow = 3.8;
    rbcHigh = 5.2;
  }

  // 2. Hemoglobin Hb (g/dL)
  let hbLow = 13.5;
  let hbHigh = 17.5;
  if (isInfant) {
    hbLow = 10.5;
    hbHigh = 13.5;
  } else if (isChild) {
    hbLow = 11.5;
    hbHigh = 14.5;
  } else if (isFemale) {
    hbLow = 12.0;
    hbHigh = 15.5;
  }

  // 3. Hematocrit HCT (%)
  let hctLow = 40.0;
  let hctHigh = 52.0;
  if (isInfant) {
    hctLow = 32.0;
    hctHigh = 40.0;
  } else if (isChild) {
    hctLow = 34.0;
    hctHigh = 43.0;
  } else if (isFemale) {
    hctLow = 36.0;
    hctHigh = 46.0;
  }

  // 4. MCV (fl)
  let mcvLow = 80;
  let mcvHigh = 100;
  if (isChild) {
    mcvLow = 75;
    mcvHigh = 88;
  }

  // 5. TLC / WBC (x10^3/cmm)
  let tlcLow = 4.0;
  let tlcHigh = 11.0;
  if (isChild) {
    tlcLow = 5.0;
    tlcHigh = 14.5;
  }

  return {
    rbc: {
      value: '',
      unit: 'x10^6/uL',
      ref: `${rbcLow.toFixed(2)} - ${rbcHigh.toFixed(2)}`,
      low: rbcLow,
      high: rbcHigh,
    },
    hb: {
      value: '',
      unit: 'g/dL',
      ref: `${hbLow.toFixed(1)} - ${hbHigh.toFixed(1)}`,
      low: hbLow,
      high: hbHigh,
    },
    hct: {
      value: '',
      unit: '%',
      ref: `${hctLow.toFixed(1)} - ${hctHigh.toFixed(1)}`,
      low: hctLow,
      high: hctHigh,
    },
    mcv: {
      value: '',
      unit: 'fl',
      ref: `${mcvLow} - ${mcvHigh}`,
      low: mcvLow,
      high: mcvHigh,
    },
    mch: {
      value: '',
      unit: 'pg',
      ref: '26.0 - 34.0',
      low: 26.0,
      high: 34.0,
    },
    mchc: {
      value: '',
      unit: 'g/dl',
      ref: '32.0 - 36.0',
      low: 32.0,
      high: 36.0,
    },
    plt: {
      value: '',
      unit: 'x10^3/cmm',
      ref: '150 - 450',
      low: 150,
      high: 450,
    },
    tlc: {
      value: '',
      unit: 'x10^3/cmm',
      ref: `${tlcLow.toFixed(1)} - ${tlcHigh.toFixed(1)}`,
      low: tlcLow,
      high: tlcHigh,
    },
    rdw_cv: {
      value: '',
      unit: '%',
      ref: '11.5 - 14.5',
      low: 11.5,
      high: 14.5,
    },
    pdw: {
      value: '',
      unit: 'fl',
      ref: '9.0 - 14.0',
      low: 9.0,
      high: 14.0,
    },
    mpv: {
      value: '',
      unit: 'fl',
      ref: '7.4 - 10.4',
      low: 7.4,
      high: 10.4,
    },
  };
}

// ----------------------------------------------------------------------
// 2. CBC DIFFERENTIAL WHITE CELL COUNTS (ISO 15189 Standards)
// ----------------------------------------------------------------------
export function getIsoCbcDiff(context: DemographicContext): Record<string, IsoDiffItemConfig> {
  const age = calculatePatientAgeYears(context.dateOfBirth, context.ageYears);
  const isPediatric = age !== null && age < 10;

  // In pediatric patients, lymphocytes predominate physiologically over neutrophils
  const lymphRelRef = isPediatric ? '30 - 60' : '18 - 44';
  const lymphAbsRef = isPediatric ? '1500 - 6500' : '960 - 4752';
  const lymphLow = isPediatric ? 30 : 18;
  const lymphHigh = isPediatric ? 60 : 44;

  const neutRelRef = isPediatric ? '30 - 55' : '40 - 75';
  const neutAbsRef = isPediatric ? '1500 - 6000' : '2000 - 7500';
  const neutLow = isPediatric ? 30 : 40;
  const neutHigh = isPediatric ? 55 : 75;

  return {
    staff: {
      rel: '',
      abs: '',
      relRef: '0 - 6',
      absRef: '0 - 600',
      low: 0,
      high: 6,
    },
    segmented: {
      rel: '',
      abs: '',
      relRef: isPediatric ? '25 - 55' : '35 - 80',
      absRef: isPediatric ? '1200 - 5500' : '1600 - 7100',
      low: isPediatric ? 25 : 35,
      high: isPediatric ? 55 : 80,
    },
    neutrophils: {
      rel: '',
      abs: '',
      relRef: neutRelRef,
      absRef: neutAbsRef,
      low: neutLow,
      high: neutHigh,
    },
    lymphocytes: {
      rel: '',
      abs: '',
      relRef: lymphRelRef,
      absRef: lymphAbsRef,
      low: lymphLow,
      high: lymphHigh,
    },
    monocytes: {
      rel: '',
      abs: '',
      relRef: '2 - 10',
      absRef: '96 - 972',
      low: 2,
      high: 10,
    },
    eosinophils: {
      rel: '',
      abs: '',
      relRef: '1 - 4',
      absRef: '40 - 432',
      low: 1,
      high: 4,
    },
    basophils: {
      rel: '',
      abs: '',
      relRef: '0 - 1',
      absRef: '0 - 100',
      low: 0,
      high: 1,
    },
  };
}

// ----------------------------------------------------------------------
// 3. COAGULATION PROFILE (ISO 15189 Standards)
// ----------------------------------------------------------------------
export interface IsoCoagConfig {
  ptSeconds: string;
  ptControl: string;
  activityPercent: string;
  inr: string;
  apttSeconds: string;
  apttControl: string;
  // Editable Reference Ranges
  refPt: string;
  refPtControl: string;
  refActivity: string;
  refInr: string;
  refAptt: string;
  refApttControl: string;
}

export function getIsoCoagDefaults(): IsoCoagConfig {
  return {
    ptSeconds: '',
    ptControl: '',
    activityPercent: '',
    inr: '',
    apttSeconds: '',
    apttControl: '',
    refPt: '11.0 - 13.5 Sec',
    refPtControl: '11.5 - 13.0 Sec',
    refActivity: '70 - 120 %',
    refInr: '0.8 - 1.2 (Therapeutic: 2.0-3.0)',
    refAptt: '25.0 - 38.0 Sec',
    refApttControl: '28.0 - 34.0 Sec',
  };
}

// ----------------------------------------------------------------------
// 4. CLINICAL CHEMISTRY & HORMONES PRESETS (ISO 15189 Demographics)
// ----------------------------------------------------------------------
export interface ChemistryPresetDef {
  name: string;
  unit: string;
  low: number;
  high: number;
  ref: string;
  notes?: string;
}

export function getIsoChemistryPresets(context: DemographicContext): ChemistryPresetDef[] {
  const sex = normalizeSex(context.sex);
  const age = calculatePatientAgeYears(context.dateOfBirth, context.ageYears);
  const isFemale = sex === 'FEMALE';
  const isChild = age !== null && age < 12;

  // Creatinine
  let creatLow = 0.7;
  let creatHigh = 1.3;
  if (isChild) {
    creatLow = 0.3;
    creatHigh = 0.7;
  } else if (isFemale) {
    creatLow = 0.5;
    creatHigh = 1.1;
  }

  // Uric Acid
  const uricLow = isFemale ? 2.6 : 3.5;
  const uricHigh = isFemale ? 6.0 : 7.2;

  // ALT (SGPT)
  const altHigh = isFemale ? 35 : 45;

  // AST (SGOT)
  const astHigh = isFemale ? 32 : 40;

  // Alkaline Phosphatase (ALP)
  const alpLow = isChild ? 100 : 44;
  const alpHigh = isChild ? 350 : 147;

  // Ferritin
  const ferrLow = isFemale ? 15 : 30;
  const ferrHigh = isFemale ? 150 : 400;

  // HDL Cholesterol
  const hdlLow = isFemale ? 50 : 40;

  return [
    {
      name: 'Blood Sugar (Random)',
      unit: 'mg/dL',
      low: 70,
      high: 140,
      ref: '70 - 140 mg/dL',
      notes: 'Post-prandial cutoff < 140 mg/dL',
    },
    {
      name: 'Fasting Plasma Glucose',
      unit: 'mg/dL',
      low: 70,
      high: 99,
      ref: '70 - 99 mg/dL',
      notes: 'Pre-diabetes: 100-125, Diabetes: >=126',
    },
    {
      name: 'HbA1c',
      unit: '%',
      low: 4.0,
      high: 5.6,
      ref: '4.0 - 5.6 %',
      notes: 'Pre-diabetic: 5.7 - 6.4 %, Diabetic >= 6.5 %',
    },
    {
      name: 'Serum Creatinine',
      unit: 'mg/dL',
      low: creatLow,
      high: creatHigh,
      ref: `${creatLow.toFixed(1)} - ${creatHigh.toFixed(1)} mg/dL`,
      notes: isFemale ? 'Female Adult ISO Interval' : isChild ? 'Pediatric ISO Interval' : 'Male Adult ISO Interval',
    },
    {
      name: 'Blood Urea',
      unit: 'mg/dL',
      low: 15,
      high: 45,
      ref: '15 - 45 mg/dL',
    },
    {
      name: 'BUN (Blood Urea Nitrogen)',
      unit: 'mg/dL',
      low: 7,
      high: 20,
      ref: '7 - 20 mg/dL',
    },
    {
      name: 'Serum Uric Acid',
      unit: 'mg/dL',
      low: uricLow,
      high: uricHigh,
      ref: `${uricLow.toFixed(1)} - ${uricHigh.toFixed(1)} mg/dL`,
    },
    {
      name: 'ALT (SGPT)',
      unit: 'U/L',
      low: 0,
      high: altHigh,
      ref: `Up to ${altHigh} U/L`,
    },
    {
      name: 'AST (SGOT)',
      unit: 'U/L',
      low: 0,
      high: astHigh,
      ref: `Up to ${astHigh} U/L`,
    },
    {
      name: 'Alkaline Phosphatase (ALP)',
      unit: 'U/L',
      low: alpLow,
      high: alpHigh,
      ref: `${alpLow} - ${alpHigh} U/L`,
      notes: isChild ? 'Higher due to bone growth' : 'Adult ISO range',
    },
    {
      name: 'Total Bilirubin',
      unit: 'mg/dL',
      low: 0.2,
      high: 1.2,
      ref: '0.2 - 1.2 mg/dL',
    },
    {
      name: 'Direct Bilirubin',
      unit: 'mg/dL',
      low: 0.0,
      high: 0.3,
      ref: '0.0 - 0.3 mg/dL',
    },
    {
      name: 'Total Cholesterol',
      unit: 'mg/dL',
      low: 0,
      high: 200,
      ref: '< 200 mg/dL',
    },
    {
      name: 'Triglycerides',
      unit: 'mg/dL',
      low: 0,
      high: 150,
      ref: '< 150 mg/dL',
    },
    {
      name: 'HDL Cholesterol',
      unit: 'mg/dL',
      low: hdlLow,
      high: 90,
      ref: `> ${hdlLow} mg/dL`,
    },
    {
      name: 'LDL Cholesterol',
      unit: 'mg/dL',
      low: 0,
      high: 100,
      ref: '< 100 mg/dL',
    },
    {
      name: 'Serum Sodium (Na+)',
      unit: 'mmol/L',
      low: 135,
      high: 145,
      ref: '135 - 145 mmol/L',
    },
    {
      name: 'Serum Potassium (K+)',
      unit: 'mmol/L',
      low: 3.5,
      high: 5.1,
      ref: '3.5 - 5.1 mmol/L',
    },
    {
      name: 'Serum Calcium (Total)',
      unit: 'mg/dL',
      low: 8.5,
      high: 10.5,
      ref: '8.5 - 10.5 mg/dL',
    },
    {
      name: 'TSH',
      unit: 'uIU/mL',
      low: 0.4,
      high: 4.2,
      ref: '0.40 - 4.20 uIU/mL',
    },
    {
      name: 'Free T3',
      unit: 'pg/mL',
      low: 2.3,
      high: 4.2,
      ref: '2.3 - 4.2 pg/mL',
    },
    {
      name: 'Free T4',
      unit: 'ng/dL',
      low: 0.8,
      high: 1.8,
      ref: '0.8 - 1.8 ng/dL',
    },
    {
      name: 'Serum Ferritin',
      unit: 'ng/mL',
      low: ferrLow,
      high: ferrHigh,
      ref: `${ferrLow} - ${ferrHigh} ng/mL`,
    },
    {
      name: 'Vitamin D (25-OH)',
      unit: 'ng/mL',
      low: 30,
      high: 100,
      ref: '30 - 100 ng/mL',
    },
    {
      name: 'Beta-hCG (Quantitative)',
      unit: 'mIU/mL',
      low: 0,
      high: 5,
      ref: 'Non-pregnant: < 5 mIU/mL',
    },
    {
      name: 'CRP (C-Reactive Protein)',
      unit: 'mg/L',
      low: 0,
      high: 6,
      ref: '< 6 mg/L',
    },
  ];
}

// ----------------------------------------------------------------------
// 5. URINE & STOOL MICROSCOPY (ISO 15189 Standards)
// ----------------------------------------------------------------------
export interface IsoMicroscopyConfig {
  sampleKind: 'Stool Analysis' | 'Urine Analysis';
  colour: string;
  reaction: string;
  consistency: string;
  mucus: string;
  blood: string;
  pusCells: string;
  rbcs: string;
  protozoa: string;
  cysts: string;
  ova: string;
  crystals: string;
  casts: string;
  bacteria: string;
  vegetableCells: string;
  // Editable Reference Ranges
  refPusCells: string;
  refRbcs: string;
  refColour: string;
  refReaction: string;
  refConsistency: string;
  refMucus: string;
  refBlood: string;
  refParasites: string;
}

export function getIsoMicroscopyDefaults(sampleKind: 'Stool Analysis' | 'Urine Analysis' = 'Stool Analysis'): IsoMicroscopyConfig {
  const isUrine = sampleKind === 'Urine Analysis';

  return {
    sampleKind,
    colour: '',
    reaction: '',
    consistency: '',
    mucus: '',
    blood: '',
    pusCells: '',
    rbcs: '',
    protozoa: '',
    cysts: '',
    ova: '',
    crystals: '',
    casts: '',
    bacteria: '',
    vegetableCells: '',
    // Calibrated ISO Normal Reference Expectations
    refPusCells: isUrine ? '0 - 5 /HPF' : '0 - 5 /HPF',
    refRbcs: isUrine ? '0 - 2 /HPF' : '0 - 5 /HPF',
    refColour: isUrine ? 'Pale Yellow / Amber' : 'Brown',
    refReaction: isUrine ? '5.0 - 7.5' : 'Neutral (6.8 - 7.2)',
    refConsistency: isUrine ? 'Clear' : 'Formed / Soft',
    refMucus: 'Absent / Nil',
    refBlood: 'Absent / Negative',
    refParasites: 'Nil / Not detected',
  };
}

/**
 * Searches and generates an ISO reference interval for an arbitrary test name or code.
 */
export function matchIsoReferenceForTest(
  testName: string,
  context: DemographicContext
): IsoReferenceResult | null {
  if (!testName) return null;
  const presets = getIsoChemistryPresets(context);
  const normalized = testName.toLowerCase().replace(/[^a-z0-9]/g, '');

  const matched = presets.find((p) => {
    const pNorm = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return pNorm === normalized || pNorm.includes(normalized) || normalized.includes(pNorm);
  });

  if (!matched) return null;

  return {
    testCode: matched.name.toUpperCase().replace(/[^A-Z0-9]/g, '_'),
    testName: matched.name,
    unit: matched.unit,
    low: matched.low,
    high: matched.high,
    ref: matched.ref,
    demographicGroup: getDemographicDescription(context),
    standard: 'ISO 15189 / CLSI C28-A3c',
    notes: matched.notes,
  };
}
