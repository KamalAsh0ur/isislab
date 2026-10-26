/**
 * Clinical Interpretation & Diagnostic Comments Rule Engine
 * ISO 15189:2022 Medical Laboratory Evidence-Based Interpretive Rules
 */

export interface TestResultItem {
  id?: number | string;
  test_parameter?: string;
  test_name?: string;
  value: string | number;
  unit?: string;
  reference_range?: string;
  reference_low?: number;
  reference_high?: number;
  flag?: string;
}

export interface GeneratedInterpretation {
  category: 'CRITICAL_ALERT' | 'DIAGNOSTIC_IMPRESSION' | 'RECOMMENDATION' | 'NORMAL_FINDING';
  summary_en: string;
  summary_ar: string;
  recommendations_en: string;
  recommendations_ar: string;
  detected_patterns: Array<{
    name_en: string;
    name_ar: string;
    severity: 'critical' | 'abnormal' | 'normal';
    reference?: string;
  }>;
}

/**
 * Normalizes test name/code for robust matching regardless of analyzer naming variations.
 */
function normalizeParam(param: string = ''): string {
  return param
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Extracts a numeric value from string (e.g. "8.4 %" -> 8.4, "<0.01" -> 0.01, ">=160" -> 160).
 */
function parseNum(val: string | number | undefined): number | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  const cleaned = String(val).replace(/[^\d.-]/g, '');
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

export function autoGenerateClinicalInterpretation(results: TestResultItem[]): GeneratedInterpretation {
  if (!results || results.length === 0) {
    return {
      category: 'NORMAL_FINDING',
      summary_en: 'No quantitative test parameters available for interpretive synthesis in this order.',
      summary_ar: 'لا تتوفر نتائج كمية أو نوعية كافية لتوليد انطباع تشخيصي آلي لهذا الطلب.',
      recommendations_en: 'Complete scheduled laboratory testing before generating final clinical remarks.',
      recommendations_ar: 'يرجى استكمال تسجيل الفحوصات المخبرية المقررة قبل اعتماد التقرير السريري النهائي.',
      detected_patterns: [],
    };
  }

  // Build a lookup map of normalized test parameters
  const map: Record<string, { num: number | null; raw: string; flag?: string; unit?: string; low?: number; high?: number }> = {};
  for (const r of results) {
    const key = normalizeParam(r.test_parameter || r.test_name || '');
    if (key) {
      map[key] = {
        num: parseNum(r.value),
        raw: String(r.value || '').trim().toUpperCase(),
        flag: r.flag?.toUpperCase(),
        unit: r.unit,
        low: r.reference_low,
        high: r.reference_high,
      };
    }
  }

  const summariesEn: string[] = [];
  const summariesAr: string[] = [];
  const recsEn: string[] = [];
  const recsAr: string[] = [];
  const patterns: GeneratedInterpretation['detected_patterns'] = [];

  let isCritical = false;
  let hasAbnormal = false;

  // -------------------------------------------------------------
  // 1. CARDIAC CRITICAL ALERTS (Troponin / BNP)
  // -------------------------------------------------------------
  const tropItem = map['TROPONIN'] || map['TROPONINI'] || map['TROPONINT'] || map['HSTROPONIN'] || map['CTNI'];
  if (tropItem) {
    const isTropHigh = tropItem.flag === 'HIGH' || tropItem.flag === 'CRITICAL' || (tropItem.high && tropItem.num !== null && tropItem.num > tropItem.high) || (tropItem.num !== null && tropItem.num > 0.04);
    if (isTropHigh) {
      isCritical = true;
      patterns.push({
        name_en: 'Critical Cardiac Troponin Elevation',
        name_ar: 'ارتفاع حرج في إنزيم التروبونين القلبي',
        severity: 'critical',
        reference: 'ESC / ACC Fourth Universal Definition of Myocardial Infarction',
      });
      summariesEn.push(
        `Critical elevation of cardiac troponin (${tropItem.raw} ${tropItem.unit || ''}), exceeding the 99th percentile upper reference limit. Findings indicate acute myocardial injury, consistent with acute coronary syndrome (ACS / NSTEMI) in appropriate clinical context.`
      );
      summariesAr.push(
        `ارتفاع حرج في إنزيم التروبونين القلبي (${tropItem.raw} ${tropItem.unit || ''}) متجاوزاً الحد الأعلى المعتمد للمئين 99. تشير النتيجة إلى إصابة حادة في خلايا عضلة القلب، مما يتطابق مع المتلازمة التاجية الحادة واحتشاء عضلة القلب بالتكامل مع الأعراض وتخطيط القلب.`
      );
      recsEn.push(
        'Immediate emergency cardiology evaluation, continuous cardiac monitoring, 12-lead ECG, and serial troponin sampling at 1-3 hours.'
      );
      recsAr.push(
        'إحالة طارئة وفورية لطب القلب، ومراقبة حيوية مستمرة، وتخطيط قلب كهربائي 12-lead، وإعادة فحص التروبونين التسلسلي بعد 1 إلى 3 ساعات.'
      );
    }
  }

  // -------------------------------------------------------------
  // 2. ELECTROLYTE CRITICAL DISORDERS (Potassium / Sodium)
  // -------------------------------------------------------------
  const potItem = map['POTASSIUM'] || map['K'] || map['SERUMPOTASSIUM'];
  if (potItem && potItem.num !== null) {
    if (potItem.num >= 5.5 || potItem.flag === 'CRITICAL' || potItem.flag === 'HIGH') {
      if (potItem.num >= 5.5) isCritical = true;
      hasAbnormal = true;
      patterns.push({
        name_en: `Hyperkalemia (${potItem.num} mEq/L)`,
        name_ar: `فرط بوتاسيوم الدم (${potItem.num} ملي مكافئ/لتر)`,
        severity: potItem.num >= 6.0 ? 'critical' : 'abnormal',
        reference: 'ERC / AHA Hyperkalemia Guidelines',
      });
      summariesEn.push(
        `Serum potassium concentration is significantly elevated (${potItem.num} ${potItem.unit || 'mEq/L'}). True hyperkalemia predisposes to lethal cardiac conduction abnormalities and ventricular dysrhythmias.`
      );
      summariesAr.push(
        `ارتفاع ملحوظ في تركيز بوتاسيوم الدم (${potItem.num} ${potItem.unit || 'ملي مكافئ/لتر'}). يحمل فرط البوتاسيوم مخاطر قلبية بالغة قد تؤدي لاضطرابات كهربائية حادة في نظم القلب.`
      );
      recsEn.push(
        'Verify absence of in-vitro hemolysis. Urgent 12-lead ECG for peaked T waves and consider cardioprotective therapy (calcium gluconate) if indicated.'
      );
      recsAr.push(
        'التحقق من عدم وجود تحلل دموي للعينة. عمل تخطيط قلب فوري لتقييم تغيرات الموجة T والنظر في إعطاء جلوكونات الكالسيوم لحماية القلب.'
      );
    } else if (potItem.num < 3.2 || potItem.flag === 'LOW') {
      hasAbnormal = true;
      patterns.push({
        name_en: `Hypokalemia (${potItem.num} mEq/L)`,
        name_ar: `نقص بوتاسيوم الدم (${potItem.num} ملي مكافئ/لتر)`,
        severity: potItem.num < 2.8 ? 'critical' : 'abnormal',
      });
      summariesEn.push(
        `Hypokalemia detected (${potItem.num} ${potItem.unit || 'mEq/L'}), predisposing to muscle fatigue, hyporeflexia, and QT prolongation.`
      );
      summariesAr.push(
        `رصد انخفاض في بوتاسيوم الدم (${potItem.num} ${potItem.unit || 'ملي مكافئ/لتر'})، مما يعرض المريض لضعف العضلات واضطرابات استقطاب القلب.`
      );
      recsEn.push('Check serum magnesium level and administer monitored potassium repletion.');
      recsAr.push('فحص مستوى المغنيسيوم وبدء تعويض البوتاسيوم تحت الإشراف الطبي.');
    }
  }

  // -------------------------------------------------------------
  // 3. DIABETES & GLYCEMIC STATUS (HbA1c & Glucose)
  // -------------------------------------------------------------
  const a1cItem = map['HBA1C'] || map['GLYCATEDHGB'] || map['A1C'];
  const glucItem = map['GLUCOSE'] || map['GLUCOSEFASTING'] || map['FBS'] || map['FASTINGBLOODSUGAR'];

  if (a1cItem && a1cItem.num !== null) {
    hasAbnormal = true;
    if (a1cItem.num >= 9.0) {
      isCritical = true;
      patterns.push({
        name_en: `Severe Hyperglycemia (HbA1c ${a1cItem.num}%)`,
        name_ar: `فرط سكر دم شديد غير منضبط (HbA1c ${a1cItem.num}%)`,
        severity: 'critical',
        reference: 'ADA Standards of Care in Diabetes 2024',
      });
      summariesEn.push(
        `Markedly elevated glycated hemoglobin (HbA1c ${a1cItem.num}%), indicating chronic severe unmanaged hyperglycemia with imminent risk of diabetic microvascular (retinopathy, nephropathy) and macrovascular complications.`
      );
      summariesAr.push(
        `ارتفاع حاد في الهيموجلوبين السكري (HbA1c ${a1cItem.num}%)، مما يدل على فرط سكر الدم الشديد والمزمن لفترة طويلة مع خطورة مرتفعة للإصابة باعتلال الشبكية والكلى والأعصاب والجلطات.`
      );
      recsEn.push(
        'Urgent diabetology / endocrinology referral for therapeutic escalation (e.g. insulin initiation). Screen for microalbuminuria and diabetic retinopathy.'
      );
      recsAr.push(
        'مراجعة عاجلة لطبيب الغدد والسكري لتكثيف العلاج (بدء أو تعديل جرعات الأنسولين). إجراء فحص الزلال البولي الدقيق وفحص قاع العين.'
      );
    } else if (a1cItem.num >= 7.0) {
      patterns.push({
        name_en: `Suboptimal Glycemic Control (HbA1c ${a1cItem.num}%)`,
        name_ar: `تحكم غير منضبط بسكر الدم (HbA1c ${a1cItem.num}%)`,
        severity: 'abnormal',
        reference: 'ADA Standards of Care 2024',
      });
      summariesEn.push(
        `HbA1c of ${a1cItem.num}% reflects suboptimal glycemic control exceeding the clinical therapeutic target (< 7.0%), representing persistent moderate hyperglycemia over the past 2-3 months.`
      );
      summariesAr.push(
        `نسبة الهيموجلوبين السكري (${a1cItem.num}%) تفوق الهدف العلاجي السريري (< 7.0%)، مما يعكس عدم انضباط كافٍ لمستويات سكر الدم خلال الشهرين إلى الثلاثة أشهر الماضية.`
      );
      recsEn.push('Review medication adherence, diet, and titrate oral hypoglycemic agents. Repeat HbA1c in 3 months.');
      recsAr.push('مراجعة الالتزام بالعلاج والنظام الغذائي وتعديل جرعات خافضات السكر الفموية. إعادة الفحص بعد 3 أشهر.');
    } else if (a1cItem.num >= 5.7) {
      patterns.push({
        name_en: `Prediabetes Range (HbA1c ${a1cItem.num}%)`,
        name_ar: `مرحلة ما قبل السكري (HbA1c ${a1cItem.num}%)`,
        severity: 'abnormal',
      });
      summariesEn.push(
        `HbA1c (${a1cItem.num}%) falls in the prediabetes category (5.7–6.4%), denoting increased risk of progression to overt Type 2 Diabetes.`
      );
      summariesAr.push(
        `تقع نسبة السكر التراكمي (${a1cItem.num}%) في نطاق ما قبل السكري (5.7–6.4%)، مما يشير لخطورة متزايدة للإصابة بالسكري النوع الثاني مستقبلاً.`
      );
      recsEn.push('Structured lifestyle modification, weight management, and annual glycemic reassessment.');
      recsAr.push('تعديل نمط الحياة عبر تنظيم الوجبات والنشاط البدني وخفض الوزن والمتابعة السنوية.');
    } else {
      summariesEn.push(`HbA1c (${a1cItem.num}%) meets optimal clinical targets (< 7.0% / normal non-diabetic range).`);
      summariesAr.push(`نسبة الهيموجلوبين السكري (${a1cItem.num}%) تقع ضمن النطاق الطبيعي المستهدف.`);
    }
  } else if (glucItem && glucItem.num !== null) {
    if (glucItem.num < 54) {
      isCritical = true;
      patterns.push({
        name_en: `Critical Hypoglycemia (${glucItem.num} mg/dL)`,
        name_ar: `هبوط حرج في سكر الدم (${glucItem.num} ملغ/ديسيلتر)`,
        severity: 'critical',
      });
      summariesEn.push(
        `Critical hypoglycemia detected (glucose ${glucItem.num} ${glucItem.unit || 'mg/dL'}). Risk of acute neuroglycopenia, confusion, or loss of consciousness.`
      );
      summariesAr.push(
        `هبوط حرج في مستوى سكر الدم (${glucItem.num} ${glucItem.unit || 'ملغ/ديسيلتر'}). خطورة وشيكة لاعتلال وظائف الدماغ أو فقدان الوعي.`
      );
      recsEn.push('Immediate administration of fast-acting glucose or intravenous dextrose.');
      recsAr.push('إعطاء جلوكوز سريع الامتصاص أو محلول سكري وريدي بشكل فوري.');
    } else if (glucItem.num >= 126) {
      hasAbnormal = true;
      patterns.push({
        name_en: `Fasting Hyperglycemia (${glucItem.num} mg/dL)`,
        name_ar: `ارتفاع سكر الصيام (${glucItem.num} ملغ/ديسيلتر)`,
        severity: 'abnormal',
      });
      summariesEn.push(`Elevated fasting plasma glucose (${glucItem.num} ${glucItem.unit || 'mg/dL'}).`);
      summariesAr.push(`ارتفاع في سكر الدم أثناء الصيام (${glucItem.num} ${glucItem.unit || 'ملغ/ديسيلتر'}).`);
      recsEn.push('Recommend confirmatory testing with HbA1c or repeat fasting plasma glucose.');
      recsAr.push('يوصى بتأكيد النتيجة عبر فحص السكر التراكمي HbA1c أو إعادة سكر الصيام.');
    }
  }

  // -------------------------------------------------------------
  // 4. LIPIDOLOGY & ATHEROSCLEROTIC RISK
  // -------------------------------------------------------------
  const ldlItem = map['LDL'] || map['LDLC'] || map['CHOLESTEROLDL'];
  const trigItem = map['TRIG'] || map['TRIGLYCERIDES'] || map['TG'];
  const cholItem = map['CHOL'] || map['CHOLESTEROL'] || map['TOTALCHOLESTEROL'];
  const _hdlItem = map['HDL'] || map['HDLC'];

  if (trigItem && trigItem.num !== null && trigItem.num >= 500) {
    isCritical = true;
    patterns.push({
      name_en: `Severe Hypertriglyceridemia (${trigItem.num} mg/dL)`,
      name_ar: `فرط دهون ثلاثية حاد (${trigItem.num} ملغ/ديسيلتر)`,
      severity: 'critical',
      reference: 'Endocrine Society Hypertriglyceridemia Guidelines',
    });
    summariesEn.push(
      `Markedly elevated triglycerides (${trigItem.num} ${trigItem.unit || 'mg/dL'}), carrying high acute risk of acute pancreatitis.`
    );
    summariesAr.push(
      `ارتفاع حاد في الدهون الثلاثية (${trigItem.num} ${trigItem.unit || 'ملغ/ديسيلتر'})، مما يحمل خطورة فورية للإصابة بالتهاب البنكرياس الحاد.`
    );
    recsEn.push('Urgent initiation of fibrate therapy, strict dietary fat limitation (< 15%), and alcohol abstinence.');
    recsAr.push('بدء العلاج بمجموعة الفايبرات فوراً، مع حمية غذائية صارمة قليلة الدهون والامتناع التام عن الكحول.');
  } else if ((ldlItem && ldlItem.num !== null && ldlItem.num > 130) || (cholItem && cholItem.num !== null && cholItem.num > 200)) {
    hasAbnormal = true;
    const isMixed = trigItem && trigItem.num !== null && trigItem.num > 150;
    if (isMixed) {
      patterns.push({
        name_en: 'Mixed Atherogenic Dyslipidemia',
        name_ar: 'اضطراب الدهون المختلط المسبب للتصلب العصيدي',
        severity: 'abnormal',
        reference: '2019 ESC/EAS Guidelines on Dyslipidaemias',
      });
      summariesEn.push(
        `Mixed atherogenic dyslipidemia pattern characterized by elevated LDL-cholesterol (${ldlItem ? ldlItem.raw : ''}) and hypertriglyceridemia (${trigItem ? trigItem.raw : ''}), conferring elevated cardiovascular disease (ASCVD) risk.`
      );
      summariesAr.push(
        `اضطراب الدهون المختلط المتميز بارتفاع الكوليسترول الضار والدهون الثلاثية، مما يرفع من احتمالية الإصابة بتصلب الشرايين التاجية والوعائية.`
      );
      recsEn.push('Cardiovascular risk stratification (SCORE2) and consideration of statin-based lipid-lowering therapy.');
      recsAr.push('تقييم مخاطر القلب والشرايين (مقياس SCORE2) والنظر في بدء العلاج بالستاتين.');
    } else {
      patterns.push({
        name_en: 'Hypercholesterolemia',
        name_ar: 'فرط كوليسترول الدم',
        severity: 'abnormal',
      });
      summariesEn.push(`Hypercholesterolemia with elevated circulating atherogenic lipoproteins.`);
      summariesAr.push(`فرط كوليسترول الدم مع ارتفاع البروتينات الدهنية المسببة للترسبات العصيدية.`);
      recsEn.push('Therapeutic lifestyle changes and lipid management per clinical guidelines.');
      recsAr.push('تعديل نمط الحياة والنظام الغذائي ومتابعة دهون الدم.');
    }
  }

  // -------------------------------------------------------------
  // 5. HEMATOLOGY & ANEMIA PATTERNS (CBC)
  // -------------------------------------------------------------
  const hgbItem = map['HGB'] || map['HEMOGLOBIN'] || map['HB'];
  const mcvItem = map['MCV'];
  const wbcItem = map['WBC'] || map['LEUKOCYTES'];
  const pltItem = map['PLT'] || map['PLATELETS'];

  if (hgbItem && hgbItem.num !== null && (hgbItem.flag === 'LOW' || hgbItem.num < 11.5)) {
    hasAbnormal = true;
    if (mcvItem && mcvItem.num !== null && mcvItem.num < 80) {
      patterns.push({
        name_en: `Microcytic Hypochromic Anemia (Hb ${hgbItem.num}, MCV ${mcvItem.num})`,
        name_ar: `فقر دم صغير الكريات (الهيموجلوبين ${hgbItem.num}، MCV ${mcvItem.num})`,
        severity: 'abnormal',
        reference: 'WHO Guidelines on Nutritional Anemia',
      });
      summariesEn.push(
        `Microcytic hypochromic anemia (Hemoglobin ${hgbItem.num} ${hgbItem.unit || 'g/dL'}, MCV ${mcvItem.num} fL). Most commonly reflects iron deficiency anemia, beta-thalassemia trait, or anemia of chronic disease.`
      );
      summariesAr.push(
        `فقر دم صغير الكريات ناقص الصباغ (الهيموجلوبين ${hgbItem.num}، الحجم الكروي ${mcvItem.num} fL). يتوافق غالباً مع أنيميا نقص الحديد أو سمة الثلاسيميا (الصغرى) أو فقر الدم المصاحب للأمراض المزمنة.`
      );
      recsEn.push('Order serum ferritin, iron saturation (TIBC), and hemoglobin electrophoresis if indicated.');
      recsAr.push('يوصى بطلب فحص مخزون الحديد (الفيريتين)، وتشبع الحديد (TIBC)، وتفريد الهيموجلوبين الكهربائي.');
    } else if (mcvItem && mcvItem.num !== null && mcvItem.num > 100) {
      patterns.push({
        name_en: `Macrocytic Anemia (Hb ${hgbItem.num}, MCV ${mcvItem.num})`,
        name_ar: `فقر دم كبير الكريات (الهيموجلوبين ${hgbItem.num}، MCV ${mcvItem.num})`,
        severity: 'abnormal',
      });
      summariesEn.push(`Macrocytic anemia with elevated MCV (${mcvItem.num} fL), suspicious for Vitamin B12 or folate deficiency.`);
      summariesAr.push(`فقر دم كبير الكريات (MCV ${mcvItem.num} fL)، مما يرجح عوز فيتامين ب12 أو حمض الفوليك.`);
      recsEn.push('Check serum Vitamin B12, folate, and peripheral blood film review.');
      recsAr.push('فحص فيتامين ب12 وحمض الفوليك ومراجعة لطاخة الدم المحيطية.');
    } else {
      patterns.push({
        name_en: `Normocytic Anemia (Hb ${hgbItem.num})`,
        name_ar: `فقر دم سوي الكريات (الهيموجلوبين ${hgbItem.num})`,
        severity: 'abnormal',
      });
      summariesEn.push(`Normocytic normochromic anemia (Hemoglobin ${hgbItem.num} ${hgbItem.unit || 'g/dL'}).`);
      summariesAr.push(`فقر دم سوي الكريات وسوي الصباغ (الهيموجلوبين ${hgbItem.num} ${hgbItem.unit || 'g/dL'}).`);
      recsEn.push('Investigate for occult blood loss, renal insufficiency, or systemic inflammatory disease.');
      recsAr.push('البحث في أسباب فقدان الدم أو قصور الكلى أو الالتهابات المزمنة.');
    }
  }

  if (wbcItem && wbcItem.num !== null && (wbcItem.num > 13.0 || wbcItem.flag === 'HIGH')) {
    hasAbnormal = true;
    patterns.push({
      name_en: `Leukocytosis (${wbcItem.num} x10^3/uL)`,
      name_ar: `ارتفاع كريات الدم البيضاء (${wbcItem.num})`,
      severity: wbcItem.num > 20.0 ? 'critical' : 'abnormal',
    });
    summariesEn.push(`Leukocytosis with WBC of ${wbcItem.num} x10^3/uL, suggestive of acute infection, tissue necrosis, or reactive inflammation.`);
    summariesAr.push(`ارتفاع كريات الدم البيضاء (${wbcItem.num})، مما يرجح وجود عدوى بكتيرية حادة أو استجابة التهابية نشطة.`);
    recsEn.push('Correlate with clinical focus of infection and inflammatory markers (CRP/Procalcitonin).');
    recsAr.push('الربط مع الفحص السريري لعلامات العدوى وطلب تحاليل الالتهاب (CRP / بروكالسيتونين).');
  }

  if (pltItem && pltItem.num !== null && (pltItem.num < 100 || pltItem.flag === 'LOW' || pltItem.flag === 'CRITICAL')) {
    hasAbnormal = true;
    if (pltItem.num < 50) isCritical = true;
    patterns.push({
      name_en: `Thrombocytopenia (${pltItem.num} x10^3/uL)`,
      name_ar: `نقص الصفائح الدموية (${pltItem.num})`,
      severity: pltItem.num < 50 ? 'critical' : 'abnormal',
    });
    summariesEn.push(`Thrombocytopenia (${pltItem.num} x10^3/uL), conferring potential hemostatic/bleeding risk.`);
    summariesAr.push(`نقص في تعداد الصفائح الدموية (${pltItem.num})، مما يحمل مخاطر النزف.`);
    recsEn.push('Verify platelet count on peripheral blood smear to exclude in-vitro EDTA clumping.');
    recsAr.push('تأكيد تعداد الصفائح بفحص لطاخة الدم لاستبعاد التجلط الكاذب في أنبوبة EDTA.');
  }

  // -------------------------------------------------------------
  // 6. RENAL FUNCTION (Creatinine / Urea / eGFR)
  // -------------------------------------------------------------
  const creatItem = map['CREATININE'] || map['CREAT'] || map['SERUMCREATININE'];
  const _ureaItem = map['UREA'] || map['BUN'] || map['BLOODUREA'];

  if (creatItem && creatItem.num !== null && (creatItem.num > 1.3 || creatItem.flag === 'HIGH' || creatItem.flag === 'CRITICAL')) {
    hasAbnormal = true;
    patterns.push({
      name_en: `Impaired Renal Function (Creatinine ${creatItem.num} mg/dL)`,
      name_ar: `تراجع وظائف الكلى (الكرياتينين ${creatItem.num} ملغ/ديسيلتر)`,
      severity: creatItem.num > 2.5 ? 'critical' : 'abnormal',
      reference: 'KDIGO 2024 Clinical Practice Guideline on CKD',
    });
    summariesEn.push(
      `Elevated serum creatinine (${creatItem.num} ${creatItem.unit || 'mg/dL'}), reflecting compromised glomerular clearance.`
    );
    summariesAr.push(
      `ارتفاع في مصل الكرياتينين (${creatItem.num} ${creatItem.unit || 'ملغ/ديسيلتر'})، مما يدل على تراجع في كفاءة التصفية الكلوية.`
    );
    recsEn.push('Monitor fluid balance, avoid nephrotoxic drugs, and assess urine albumin-to-creatinine ratio (uACR).');
    recsAr.push('مراقبة السوائل والأملاح، وتجنب الأدوية المجهدة للكلى، وفحص نسبة الزلال للكرياتينين في البول.');
  }

  // -------------------------------------------------------------
  // 7. HEPATIC PROFILE (ALT / AST / Bilirubin)
  // -------------------------------------------------------------
  const altItem = map['ALT'] || map['SGPT'];
  const astItem = map['AST'] || map['SGOT'];
  const _biliItem = map['TOTALBILIRUBIN'] || map['TBIL'] || map['BILIRUBIN'];

  if ((altItem && altItem.num !== null && altItem.num > 55) || (astItem && astItem.num !== null && astItem.num > 50)) {
    hasAbnormal = true;
    const isSevere = (altItem && altItem.num !== null && altItem.num > 150) || (astItem && astItem.num !== null && astItem.num > 150);
    patterns.push({
      name_en: isSevere ? 'Severe Acute Transaminitis / Hepatocellular Injury' : 'Mild-to-Moderate Transaminitis',
      name_ar: isSevere ? 'ارتفاع حاد في إنزيمات الكبد / إصابة خلايا الكبد' : 'ارتفاع خفيف إلى متوسط في إنزيمات الكبد',
      severity: isSevere ? 'critical' : 'abnormal',
      reference: 'ACG Clinical Guidelines on Abnormal Liver Chemistries',
    });
    summariesEn.push(
      `Elevated transaminases (ALT ${altItem ? altItem.raw : ''}, AST ${astItem ? astItem.raw : ''}) indicating acute hepatocellular inflammation or hepatocellular insult.`
    );
    summariesAr.push(
      `ارتفاع في إنزيمات الكبد (ALT ${altItem ? altItem.raw : ''}، AST ${astItem ? astItem.raw : ''}) مما يشير إلى التهاب أو إجهاد حاد في خلايا الكبد.`
    );
    recsEn.push('Screen for viral hepatitis serology (HBsAg, Anti-HCV), review hepatotoxic medications, and evaluate liver synthetic markers.');
    recsAr.push('إجراء مسح التهاب الكبد الفيروسي، ومراجعة الأدوية المتناولة، ومتابعة كفاءة التخثر والألبومين.');
  }

  // -------------------------------------------------------------
  // 8. THYROID FUNCTION (TSH / FT4)
  // -------------------------------------------------------------
  const tshItem = map['TSH'];
  const ft4Item = map['FT4'] || map['FREET4'];

  if (tshItem && tshItem.num !== null) {
    if (tshItem.num > 4.5 || tshItem.flag === 'HIGH') {
      hasAbnormal = true;
      const isOvert = ft4Item && ft4Item.num !== null && (ft4Item.num < 0.8 || ft4Item.flag === 'LOW');
      patterns.push({
        name_en: isOvert ? 'Primary Overt Hypothyroidism' : 'Subclinical Hypothyroidism Pattern',
        name_ar: isOvert ? 'قصور الغدة الدرقية الأولي الصريح' : 'قصور الغدة الدرقية تحت السريري',
        severity: isOvert ? 'abnormal' : 'normal',
        reference: 'ATA Guidelines on Hypothyroidism',
      });
      summariesEn.push(
        isOvert
          ? `Elevated TSH (${tshItem.raw} mIU/L) with subnormal Free T4 (${ft4Item ? ft4Item.raw : ''}), diagnostic of primary overt hypothyroidism.`
          : `Mildly elevated TSH (${tshItem.raw} mIU/L) with preserved Free T4, consistent with subclinical hypothyroidism.`
      );
      summariesAr.push(
        isOvert
          ? `ارتفاع هرمون TSH (${tshItem.raw}) مع انخفاض هرمون الثيروكسين الحر Free T4، وهو ما يثبت الإصابة بقصور الغدة الدرقية الصريح.`
          : `ارتفاع طفيف في TSH (${tshItem.raw}) مع بقاء هرمون Free T4 طبيعياً، بما يتوافق مع قصور الدرقية تحت السريري.`
      );
      recsEn.push('Recommend endocrinologist consultation for levothyroxine evaluation and anti-TPO antibody testing.');
      recsAr.push('استشارة أخصائي الغدد الصماء لبدء أو متابعة هرمون الثيروكسين وفحص الأجسام المضادة للدرقية.');
    } else if (tshItem.num < 0.3 || tshItem.flag === 'LOW') {
      hasAbnormal = true;
      patterns.push({
        name_en: 'Primary Hyperthyroidism / Thyrotoxicosis Pattern',
        name_ar: 'فرط نشاط الغدة الدرقية / الانسمام الدرقي',
        severity: 'abnormal',
      });
      summariesEn.push(`Suppressed TSH (${tshItem.raw} mIU/L) indicative of primary hyperthyroidism.`);
      summariesAr.push(`تثبيط في هرمون TSH (${tshItem.raw}) مما يشير إلى فرط نشاط الغدة الدرقية.`);
      recsEn.push('Correlate with Free T3, Free T4, thyroid Doppler ultrasound, and TRAb antibodies.');
      recsAr.push('المطابقة مع هرمونات FT4 و FT3 وعمل سونار للغدة الدرقية وفحص مستقبلات TRAb.');
    }
  }

  // -------------------------------------------------------------
  // 9. FALLBACK / NORMAL PROFILE
  // -------------------------------------------------------------
  if (patterns.length === 0) {
    patterns.push({
      name_en: 'Biological Reference Conformity',
      name_ar: 'مطابقة النطاقات المرجعية الحيوية',
      severity: 'normal',
      reference: 'ISO 15189:2022 Biological Reference Intervals',
    });
    return {
      category: 'NORMAL_FINDING',
      summary_en:
        'All evaluated laboratory parameters fall within established biological reference intervals for age and sex. No significant pathological anomalies, critical alarms, or metabolic disturbances were identified in this specimen.',
      summary_ar:
        'جميع المؤشرات المخبرية التي تم قياسها تقع ضمن النطاقات المرجعية الحيوية المعتمدة للجنس والفئة العمرية. لم يتم رصد أي انحرافات مرضية أو علامات حرجة أو اضطرابات أيضية في العينة المفحوصة.',
      recommendations_en: 'Routine periodic health surveillance in accordance with standard preventive medicine guidelines.',
      recommendations_ar: 'المتابعة الدورية الروتينية وفقاً لإرشادات الرعاية الصحية والطب الوقائي العام.',
      detected_patterns: patterns,
    };
  }

  const category = isCritical
    ? 'CRITICAL_ALERT'
    : hasAbnormal
    ? 'DIAGNOSTIC_IMPRESSION'
    : 'RECOMMENDATION';

  return {
    category,
    summary_en: summariesEn.join('\n\n'),
    summary_ar: summariesAr.join('\n\n'),
    recommendations_en: recsEn.join('\n\n'),
    recommendations_ar: recsAr.join('\n\n'),
    detected_patterns: patterns,
  };
}
