/**
 * ISO 6710 & ISO 15189 Strict Specimen Container & Tube Color Standards
 * Enforces non-negotiable tube cap colors and additives according to clinical test discipline.
 */

import { STANDARD_TUBES, type TubeOption } from '../components/Samples/TubeColorPicker';

export interface ExtendedTubeOption extends TubeOption {
  specimenKind?: 'VENOUS_BLOOD' | 'URINE' | 'STOOL' | 'SWAB' | 'OTHER';
  isoStandardRef: string;
}

export const ALL_ISO_SPECIMEN_CONTAINERS: ExtendedTubeOption[] = [
  ...STANDARD_TUBES.map((t) => ({
    ...t,
    specimenKind: 'VENOUS_BLOOD' as const,
    isoStandardRef: 'ISO 6710:2017 / ISO 15189:2022',
  })),
  {
    id: 'urine_container',
    name: 'Sterile Urine Container (Yellow / White)',
    color: '#eab308',
    border: '#ca8a04',
    additive: 'Preservative-free Sterile Cup',
    department: 'Urinalysis & Urine Microscopy',
    specimenKind: 'URINE',
    isoStandardRef: 'ISO 15189:2022 Pre-analytical',
  },
  {
    id: 'stool_container',
    name: 'Clean Stool Container (Brown / Clear with Spoon)',
    color: '#78350f',
    border: '#451a03',
    additive: 'Clean leak-proof with collection spoon',
    department: 'Stool Examination & Parasitology',
    specimenKind: 'STOOL',
    isoStandardRef: 'ISO 15189:2022 Pre-analytical',
  },
  {
    id: 'culture_container',
    name: 'Sterile Swab / Transport Media / Blood Culture Bottle',
    color: '#0284c7',
    border: '#0369a1',
    additive: 'Stuart / Amies Media / Broth',
    department: 'Microbiology Culture & Sensitivity',
    specimenKind: 'SWAB',
    isoStandardRef: 'ISO 15189:2022 / CLSI M40-A2',
  },
];

export interface MandatoryTubeRule {
  tube: ExtendedTubeOption;
  isStrict: boolean;
  reasonEn: string;
  reasonAr: string;
  allowedAlternatives?: string[]; // IDs of acceptable secondary options
}

/**
 * Determines the mandatory ISO collection tube or container for a given test type or discipline.
 */
export function getMandatoryTubeForTest(testTypeOrDiscipline: string = ''): MandatoryTubeRule {
  const norm = testTypeOrDiscipline.toLowerCase().replace(/[^a-z0-9]/g, ' ');

  // 1. CBC / Hematology / Blood Film / HbA1c -> PURPLE / LAVENDER (EDTA K2/K3) [NON-NEGOTIABLE]
  if (
    norm.includes('cbc') ||
    norm.includes('blood picture') ||
    norm.includes('hematology') ||
    norm.includes('haematology') ||
    norm.includes('blood count') ||
    norm.includes('hemoglobin') ||
    norm.includes('hba1c') ||
    norm.includes('blood film') ||
    norm.includes('malaria film') ||
    norm.includes('platelet')
  ) {
    const lavenderTube = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'lavender')!;
    return {
      tube: lavenderTube,
      isStrict: true,
      reasonEn: 'ISO 6710 & ISO 15189 strictly mandate Purple / Lavender Tube (K2/K3 EDTA). EDTA chelates calcium to prevent clotting while preserving red & white cell morphology and platelet sizing. Non-negotiable.',
      reasonAr: 'معيار ISO 6710 و ISO 15189 يلزم قطعاً استخدام الأنبوبة البنفسجية (EDTA K2/K3). تمنع التجلط وتحافظ تماماً على شكل وحجم خلايا الدم والصفائح. لا يقبل التفاوض.',
      allowedAlternatives: ['lavender'],
    };
  }

  // 2. Coagulation / PT / PTT / INR / Fibrinogen / D-Dimer -> LIGHT BLUE (3.2% Sodium Citrate) [NON-NEGOTIABLE]
  if (
    norm.includes('coagulation') ||
    norm.includes('prothrombin') ||
    norm.includes('pt ') ||
    norm.includes('pt') ||
    norm.includes('inr') ||
    norm.includes('aptt') ||
    norm.includes('ptt') ||
    norm.includes('fibrinogen') ||
    norm.includes('d dimer')
  ) {
    const blueTube = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'light_blue')!;
    return {
      tube: blueTube,
      isStrict: true,
      reasonEn: 'ISO 6710 & CLSI H21-A5 strictly mandate Light Blue Tube (3.2% Buffered Sodium Citrate, 9:1 blood-to-anticoagulant ratio) for all coagulation factor assays. Non-negotiable.',
      reasonAr: 'معيار ISO 6710 و CLSI H21-A5 يوجب حصرياً الأنبوبة الزرقاء الفاتحة (3.2% سترات الصوديوم بنسبة 1:9) لفحوصات سيولة وتخثر الدم. لا يقبل التفاوض.',
      allowedAlternatives: ['light_blue'],
    };
  }

  // 3. Stool Examination -> STOOL CONTAINER [NON-NEGOTIABLE]
  if (norm.includes('stool') || norm.includes('feces') || norm.includes('fecal') || norm.includes('parasite')) {
    const stoolContainer = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'stool_container')!;
    return {
      tube: stoolContainer,
      isStrict: true,
      reasonEn: 'ISO 15189 mandates a clean, dry, leak-proof wide-mouth stool container with an integrated collection spoon. Non-negotiable.',
      reasonAr: 'معيار ISO 15189 يلزم استخدام حاوية براز معقمة ومحكمة الغلق ومزودة بملعقة أخذ العينات. لا يقبل التفاوض.',
      allowedAlternatives: ['stool_container'],
    };
  }

  // 4. Urine Analysis / Urinalysis -> URINE CONTAINER [NON-NEGOTIABLE]
  if (norm.includes('urine') || norm.includes('urinalysis')) {
    const urineContainer = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'urine_container')!;
    return {
      tube: urineContainer,
      isStrict: true,
      reasonEn: 'ISO 15189 mandates a sterile, chemically clean, leak-proof screw-cap urine cup for physical and microscopic urinalysis. Non-negotiable.',
      reasonAr: 'معيار ISO 15189 يلزم استخدام كوب بول معقم ومحكم الإغلاق للفحص الفيزيائي والمجهري. لا يقبل التفاوض.',
      allowedAlternatives: ['urine_container'],
    };
  }

  // 5. Microbiology Culture & Sensitivity -> STERILE SWAB / CULTURE BOTTLE [NON-NEGOTIABLE]
  if (norm.includes('culture') || norm.includes('sensitivity') || norm.includes('antibiogram') || norm.includes('swab')) {
    const cultureContainer = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'culture_container')!;
    return {
      tube: cultureContainer,
      isStrict: true,
      reasonEn: 'ISO 15189 & CLSI M40-A2 mandate sterile transport medium or blood culture broth to maintain pathogen viability without overgrowth. Non-negotiable.',
      reasonAr: 'معيار ISO 15189 يلزم استخدام مسحات معقمة في وسط ناقل أو زجاجات مزارع دم مخصصة للحفاظ على البكتيريا. لا يقبل التفاوض.',
      allowedAlternatives: ['culture_container'],
    };
  }

  // 6. Blood Glucose / GTT / Lactate -> GRAY TOP (Sodium Fluoride / K-Oxalate)
  if (norm.includes('glucose') || norm.includes('sugar') || norm.includes('gtt') || norm.includes('lactate')) {
    const grayTube = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'gray')!;
    return {
      tube: grayTube,
      isStrict: true,
      reasonEn: 'ISO 6710 recommends Gray Top (Sodium Fluoride / Potassium Oxalate) to inhibit in-vitro enzymatic glycolysis. Gold SST is an acceptable secondary if centrifuged within 30 minutes.',
      reasonAr: 'توصي معايير ISO 6710 بالأنبوبة الرمادية (فلوريد الصوديوم) لمنع تحلل الجلوكوز بفعل الإنزيمات. يقبل SST أصفر كبديل إذا تم الفصل خلال 30 دقيقة.',
      allowedAlternatives: ['gray', 'gold', 'red'],
    };
  }

  // 7. ESR (Westergren) -> BLACK TOP
  if (norm.includes('esr') || norm.includes('sedimentation')) {
    const blackTube = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'black')!;
    return {
      tube: blackTube,
      isStrict: true,
      reasonEn: 'ISO 6710 & ICSH recommend Black Top (Sodium Citrate 4:1) for standard Westergren sedimentation rate.',
      reasonAr: 'توصي معايير ISO 6710 و ICSH بالأنبوبة السوداء (سترات الصوديوم 1:4) لفحص سرعة الترسيب ويسترجين.',
      allowedAlternatives: ['black', 'lavender'],
    };
  }

  // 8. General Clinical Chemistry, Liver, Kidney, Lipid, Hormones, Serology -> GOLD SST / RED CLOT ACTIVATOR
  const goldTube = ALL_ISO_SPECIMEN_CONTAINERS.find((t) => t.id === 'gold')!;
  return {
    tube: goldTube,
    isStrict: true,
    reasonEn: 'ISO 6710 mandates Gold Top (SST with Gel Separator & Clot Activator) or Red Top (Plain Silica Clot) for Serum Clinical Chemistry, Serology, and Hormonal Immunoassays.',
    reasonAr: 'يلزم معيار ISO 6710 الأنبوبة الصفراء (SST مع جل فاصل ومنشط تجلط) أو الحمراء لفحوصات المصل الكيميائية والهرمونية والمناعية.',
    allowedAlternatives: ['gold', 'red'],
  };
}

/**
 * Validates whether a selected tube or container complies strictly with the test requirements.
 */
export function validateTubeCompliance(
  testTypeOrDiscipline: string,
  selectedTubeIdOrColor: string
): { isCompliant: boolean; rule: MandatoryTubeRule; warningMessageEn?: string; warningMessageAr?: string } {
  const rule = getMandatoryTubeForTest(testTypeOrDiscipline);
  const targetId = rule.tube.id.toLowerCase();
  const targetColor = rule.tube.color.toLowerCase();
  const input = selectedTubeIdOrColor.trim().toLowerCase();

  const isMatched =
    input === targetId ||
    input === targetColor ||
    (rule.allowedAlternatives && rule.allowedAlternatives.some((alt) => alt.toLowerCase() === input));

  if (isMatched) {
    return { isCompliant: true, rule };
  }

  return {
    isCompliant: false,
    rule,
    warningMessageEn: `NON-NEGOTIABLE ISO 6710 SPECIMEN ERROR: Test "${testTypeOrDiscipline}" strictly requires ${rule.tube.name}. Selected container does not comply with pre-analytical safety standards.`,
    warningMessageAr: `مخالفة غير قابلة للتفاوض لمعيار ISO 6710: الفحص "${testTypeOrDiscipline}" يتطلب حتماً ${rule.tube.name}. الحاوية المختارة لا تطابق معايير السلامة السريرية.`,
  };
}
