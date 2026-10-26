import React, { forwardRef } from 'react';
import { format } from 'date-fns';
import Barcode from 'react-barcode';
import { useTranslation } from '../i18n';
import type { ClinicalInterpretation } from '../types/interpretation';

export interface LabReportTemplateProps {
  order: any;
  patient: any;
  results: any[];
  isPreliminary?: boolean;
  clinicalInterpretation?: ClinicalInterpretation | null;
  letterheadMode?: boolean;
}

const safeFormatDate = (val: any, formatPattern = 'dd-MM-yyyy HH:mm', fallback = '—'): string => {
  if (!val) return fallback;
  try {
    let d: Date;
    if (val instanceof Date) {
      d = val;
    } else if (typeof val === 'number') {
      d = val < 1e11 ? new Date(val * 1000) : new Date(val);
    } else if (typeof val === 'string') {
      const num = Number(val);
      if (!isNaN(num) && num > 0) {
        d = num < 1e11 ? new Date(num * 1000) : new Date(num);
      } else {
        d = new Date(val);
      }
    } else {
      return fallback;
    }
    if (isNaN(d.getTime())) return fallback;
    return format(d, formatPattern);
  } catch {
    return fallback;
  }
};

const calculateAge = (dob?: string, fallbackAge?: any): string => {
  if (fallbackAge !== undefined && fallbackAge !== null && fallbackAge !== '') {
    return `${fallbackAge} Y`;
  }
  if (!dob) return '—';
  try {
    const birthDate = new Date(dob);
    if (isNaN(birthDate.getTime())) return '—';
    const today = new Date();
    let ageYears = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      ageYears--;
    }
    if (ageYears <= 0) {
      const diffTime = Math.abs(today.getTime() - birthDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays < 30) return `${diffDays} D`;
      const diffMonths = Math.floor(diffDays / 30.4);
      return `${diffMonths} M`;
    }
    return `${ageYears} Y`;
  } catch {
    return '—';
  }
};

const formatSex = (sex?: string): string => {
  if (!sex) return '—';
  const s = sex.trim().toUpperCase();
  if (s === 'F' || s === 'FEMALE' || s === 'أنثى') return 'Female';
  if (s === 'M' || s === 'MALE' || s === 'ذكر') return 'Male';
  return sex;
};

// Check if a result value is abnormal based on flag or reference range
const checkIsAbnormal = (result: any): boolean => {
  const flag = (result?.flag || '').toUpperCase();
  if (flag === 'HIGH' || flag === 'LOW' || flag === 'ABNORMAL' || flag === 'CRITICAL') {
    return true;
  }
  const rawVal = result?.value !== undefined && result?.value !== null ? String(result.value).trim() : '';
  if (rawVal.startsWith('*')) return true;

  if (result?.reference_low !== undefined && result?.reference_high !== undefined) {
    const num = parseFloat(rawVal);
    if (!isNaN(num) && (num < result.reference_low || num > result.reference_high)) {
      return true;
    }
  }
  return false;
};

// Helper to determine report category
interface ReportCategoryInfo {
  title: string;
  type: 'hematology' | 'microbiology' | 'chemistry' | 'general';
}

const detectReportCategory = (order: any, results: any[]): ReportCategoryInfo => {
  const testType = (order?.test_type || '').toLowerCase();
  const allTestNames = results.map(r => (r.test_parameter || r.test_name || '').toLowerCase()).join(' ');

  // 1. Microbiology / Parasitology / Stool / Urine check FIRST
  if (
    testType.includes('stool') ||
    testType.includes('urine') ||
    testType.includes('microbiology') ||
    testType.includes('parasit') ||
    testType.includes('culture') ||
    allTestNames.includes('pus cells') ||
    allTestNames.includes('protozoa') ||
    allTestNames.includes('cysts') ||
    allTestNames.includes('consistency')
  ) {
    return { title: 'Microbiology Report', type: 'microbiology' };
  }

  // 2. Hematology check
  if (
    testType.includes('cbc') ||
    testType.includes('hematology') ||
    testType.includes('blood picture') ||
    testType.includes('blood count') ||
    allTestNames.includes('hemoglobin') ||
    allTestNames.includes('platelet') ||
    allTestNames.includes('leucocytic') ||
    allTestNames.includes('tlc')
  ) {
    return { title: 'Hematology Report', type: 'hematology' };
  }

  // 3. Coagulation check
  if (
    testType.includes('coagulation') ||
    testType.includes('inr') ||
    testType.includes('prothrombin') ||
    allTestNames.includes('inr') ||
    allTestNames.includes('prothrombin')
  ) {
    return { title: 'Coagulation Report', type: 'chemistry' };
  }

  // 4. Clinical Chemistry check
  if (
    testType.includes('chem') ||
    testType.includes('sugar') ||
    testType.includes('glucose') ||
    testType.includes('lipid') ||
    testType.includes('liver') ||
    testType.includes('kidney') ||
    testType.includes('renal') ||
    testType.includes('metabolic') ||
    allTestNames.includes('glucose') ||
    allTestNames.includes('sugar') ||
    allTestNames.includes('hba1c') ||
    allTestNames.includes('creatinine') ||
    allTestNames.includes('urea')
  ) {
    return { title: 'Clinical Chemistry Report', type: 'chemistry' };
  }

  return { title: 'Clinical Laboratory Report', type: 'general' };
};

// Detect Profile Header (e.g. Complete Blood Picture (CBC), Stool Analysis)
const detectProfileHeader = (order: any, categoryType: string): string | null => {
  const rawType = (order?.test_type || '').trim();
  const lower = rawType.toLowerCase();

  if (categoryType === 'hematology') {
    if (lower.includes('cbc') || lower.includes('blood picture') || lower.includes('complete blood') || !rawType) {
      return 'Complete Blood Picture (CBC)';
    }
    return rawType;
  }

  if (categoryType === 'microbiology') {
    if (lower.includes('stool')) return 'Stool Analysis';
    if (lower.includes('urine')) return 'Urine Analysis';
    return rawType || 'Microbiological Examination';
  }

  if (lower.includes('profile') || lower.includes('panel') || lower.includes('function') || lower.includes('analysis')) {
    return rawType;
  }

  return null;
};

// CBC Differential White Cell Count definition
interface DifferentialItem {
  key: string;
  name: string;
  relativeRange: string;
  absoluteRange: string;
}

const DIFFERENTIAL_ITEMS: DifferentialItem[] = [
  { key: 'staff', name: 'Staff', relativeRange: 'Up to 6', absoluteRange: '0 - 1200' },
  { key: 'segmented', name: 'Segmented', relativeRange: '35 - 80', absoluteRange: '1600 - 7100' },
  { key: 'neutrophils', name: 'Neutrophils', relativeRange: '40 - 75', absoluteRange: '2000 - 7500' },
  { key: 'lymphocytes', name: 'Lymphocytes', relativeRange: '18 - 44', absoluteRange: '960 - 4752' },
  { key: 'monocytes', name: 'Monocytes', relativeRange: 'Up to 10', absoluteRange: '96 - 972' },
  { key: 'eosinophils', name: 'Eosinophils', relativeRange: 'Up to 3', absoluteRange: 'Up to 432' },
  { key: 'basophils', name: 'Basophils', relativeRange: 'Up to 1', absoluteRange: '0 - 100' },
];

const LabReportTemplate = forwardRef<HTMLDivElement, LabReportTemplateProps>(
  ({ order, patient, results, isPreliminary = false, clinicalInterpretation, letterheadMode = true }, ref) => {
    const { isRTL } = useTranslation();

    // Patient & Order Identifiers
    const labNo = order?.lab_no || order?.sample_id || order?.order_id || (order?.id ? String(order.id) : '—');
    const patientNo = patient?.mrn || patient?.patient_id || (patient?.id ? String(patient.id) : '—');
    const rawVal = String(order?.barcode || patient?.patient_id || order?.order_id || (patientNo !== '—' ? patientNo : '') || '000000').trim();
    const barcodeRaw = rawVal.replace(/[^\x20-\x7E]/g, '').trim() || '000000';

    // Patient Name: Display Arabic Name if present, fallback to English or combined
    const patientName = patient?.name_ar && patient?.name_en
      ? `${patient.name_ar} / ${patient.name_en}`
      : patient?.name_ar || patient?.name_en || '—';

    // Dates
    const requestDate = safeFormatDate(order?.requested_date || order?.created_at, 'dd-MM-yyyy HH:mm', '—');
    const printDate = format(new Date(), 'dd-MM-yyyy HH:mm');

    // Demographics
    const ageStr = calculateAge(patient?.date_of_birth, patient?.age);
    const sexStr = formatSex(patient?.sex);
    const referringDoctor = order?.referred_by || order?.requested_by || patient?.referring_physician || '—';

    // Report Classification
    const categoryInfo = detectReportCategory(order, results);
    const profileHeader = detectProfileHeader(order, categoryInfo.type);

    // Filter/Split tests for CBC and Differential white cell Count
    const isHematologyCbc = categoryInfo.type === 'hematology';
    
    // Check if differential rows exist in results
    const differentialMap = new Map<string, any>();
    const mainCbcResults: any[] = [];
    const regularResults: any[] = [];

    if (isHematologyCbc) {
      results.forEach((r) => {
        const pName = (r.test_parameter || r.test_name || '').toLowerCase();
        let matchedDiff = false;
        for (const item of DIFFERENTIAL_ITEMS) {
          if (pName.includes(item.key)) {
            differentialMap.set(item.key, r);
            matchedDiff = true;
            break;
          }
        }
        if (!matchedDiff) {
          mainCbcResults.push(r);
        }
      });
    } else {
      results.forEach((r) => regularResults.push(r));
    }

    // TLC value for calculating absolute differential counts if not provided
    let tlcNum: number | null = null;
    if (isHematologyCbc) {
      const tlcItem = results.find((r) => {
        const p = (r.test_parameter || r.test_name || '').toLowerCase();
        return p.includes('tlc') || p.includes('total leucocytic') || p.includes('wbc');
      });
      if (tlcItem?.value) {
        const n = parseFloat(String(tlcItem.value).replace(/[^0-9.]/g, ''));
        if (!isNaN(n)) tlcNum = n;
      }
    }

    // Microbiology Grouping (Physical Examination vs Microscopic Examination)
    const isMicrobiology = categoryInfo.type === 'microbiology';
    const physicalGroup: any[] = [];
    const microscopicGroup: any[] = [];
    const generalMicroGroup: any[] = [];

    if (isMicrobiology) {
      results.forEach((r) => {
        const pName = (r.test_parameter || r.test_name || '').toLowerCase();
        if (
          pName.includes('colour') ||
          pName.includes('color') ||
          pName.includes('reaction') ||
          pName.includes('odour') ||
          pName.includes('odor') ||
          pName.includes('mucus') ||
          pName.includes('consistency') ||
          pName.includes('food') ||
          pName.includes('blood') ||
          pName.includes('aspect') ||
          pName.includes('appearance') ||
          pName.includes('gravity') ||
          pName.includes('ph')
        ) {
          physicalGroup.push(r);
        } else if (
          pName.includes('pus') ||
          pName.includes('rbc') ||
          pName.includes('protozoa') ||
          pName.includes('cyst') ||
          pName.includes('ova') ||
          pName.includes('larva') ||
          pName.includes('flagellate') ||
          pName.includes('ciliate') ||
          pName.includes('fat') ||
          pName.includes('muscle') ||
          pName.includes('starch') ||
          pName.includes('vegetable') ||
          pName.includes('parasite') ||
          pName.includes('artifact') ||
          pName.includes('cast') ||
          pName.includes('crystal') ||
          pName.includes('epithelial') ||
          pName.includes('yeast') ||
          pName.includes('bacteria')
        ) {
          microscopicGroup.push(r);
        } else {
          generalMicroGroup.push(r);
        }
      });
    }

    // Extract Comments and Interpretation
    const latestVer = clinicalInterpretation?.latest_version;
    const clinicalComment =
      latestVer?.summary_text_en ||
      latestVer?.summary_text_ar ||
      results.find((r) => r.comment && r.comment.trim() !== '')?.comment ||
      order?.notes ||
      (isPreliminary ? 'Preliminary report. Final verification pending.' : null);

    return (
      <div
        ref={ref}
        className="bg-white text-black w-full max-w-[210mm] mx-auto min-h-[297mm] p-6 sm:p-8 flex flex-col font-sans box-border select-none"
        style={{ fontFamily: "Arial, 'Segoe UI', Tahoma, Helvetica, sans-serif" }}
      >
        {/* Top Header Clearance / Letterhead Mode */}
        {letterheadMode ? (
          <div
            className="h-[32mm] print:h-[32mm] w-full shrink-0"
            aria-label="Reserved for Lab Pre-printed Header"
          />
        ) : (
          /* Official Digital Header */
          <div className="flex justify-between items-center border-b-2 border-black pb-3 mb-4 shrink-0">
            <div>
              <h1 className="text-xl font-bold tracking-wider text-black">
                ISIS LAB
              </h1>
              <p className="text-xs text-slate-600 font-medium">
                Clinical Diagnostic & Analytical Laboratories • ISO 15189:2022
              </p>
            </div>
            <div className="text-right text-xs">
              <p className="font-semibold text-black">ISIS Lab maintainers Healthcare</p>
              <p className="text-slate-500 text-[11px]">Tel: +20 (0) 100 000 0000</p>
            </div>
          </div>
        )}

        {/* Patient / Order Demographics Box (Clean 1px Solid Black Grid) */}
        <div className="w-full shrink-0 mb-3">
          <table className="w-full border-collapse border border-black text-xs text-black">
            <tbody>
              {/* Row 1: Lab No. | Value | Patient No. | Value | Barcode */}
              <tr className="border-b border-black">
                <td className="font-bold border-r border-black px-2 py-1 w-[15%]">
                  Lab No.
                </td>
                <td className="font-bold border-r border-black px-2 py-1 w-[18%]">
                  {labNo}
                </td>
                <td className="font-bold border-r border-black px-2 py-1 w-[15%]">
                  Patient No.
                </td>
                <td className="font-bold border-r border-black px-2 py-1 w-[18%]">
                  {patientNo}
                </td>
                <td
                  colSpan={2}
                  className="px-2 py-0.5 text-center align-middle w-[34%] bg-white"
                >
                  <div className="flex flex-col items-center justify-center min-h-[36px]">
                    {barcodeRaw ? (
                      <Barcode
                        value={barcodeRaw}
                        height={24}
                        width={1.1}
                        fontSize={10}
                        margin={0}
                        displayValue={true}
                        text={`*${barcodeRaw}*`}
                        format="CODE128"
                      />
                    ) : (
                      <span className="font-mono text-xs">*000000*</span>
                    )}
                  </div>
                </td>
              </tr>

              {/* Row 2: Name | Arabic/English Patient Name | Request Date | Value */}
              <tr className="border-b border-black">
                <td className="font-bold border-r border-black px-2 py-1">
                  Name
                </td>
                <td
                  colSpan={3}
                  className="font-bold border-r border-black px-2 py-1 text-sm text-center"
                  dir="auto"
                >
                  {patientName}
                </td>
                <td className="font-bold border-r border-black px-2 py-1 w-[16%]">
                  Request Date
                </td>
                <td className="px-2 py-1 font-mono text-[11px] w-[18%]">
                  {requestDate}
                </td>
              </tr>

              {/* Row 3: Age | Sex | Printing Date */}
              <tr className="border-b border-black">
                <td className="font-bold border-r border-black px-2 py-1">
                  Age
                </td>
                <td className="border-r border-black px-2 py-1 font-semibold">
                  {ageStr}
                </td>
                <td className="font-bold border-r border-black px-2 py-1">
                  Sex
                </td>
                <td className="border-r border-black px-2 py-1 font-semibold">
                  {sexStr}
                </td>
                <td className="font-bold border-r border-black px-2 py-1">
                  Printing Date
                </td>
                <td className="px-2 py-1 font-mono text-[11px]">
                  {printDate}
                </td>
              </tr>

              {/* Row 4: Referring Doctor & Specimen Type */}
              <tr>
                <td className="font-bold border-r border-black px-2 py-1">
                  Ref.By Prof.Dr
                </td>
                <td
                  colSpan={3}
                  className="font-bold border-r border-black px-2 py-1"
                  dir="auto"
                >
                  {referringDoctor}
                </td>
                <td className="font-bold border-r border-black px-2 py-1 w-[16%]">
                  Specimen
                </td>
                <td className="px-2 py-1 font-mono text-[11px] w-[18%]">
                  {order?.specimen_type || order?.container || 'Serum / Whole Blood'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Shaded Report Category Ribbon Banner */}
        <div className="w-full bg-[#eeeeee] border-t border-b border-black py-1 px-4 my-2 text-center shrink-0">
          <h2 className="text-sm font-bold tracking-wider underline text-black">
            {categoryInfo.title}
          </h2>
        </div>

        {/* Profile Header (e.g. Complete Blood Picture (CBC), Stool Analysis) */}
        {profileHeader && (
          <div className="font-bold text-xs text-black mt-1 mb-2 shrink-0">
            {profileHeader}
          </div>
        )}

        {/* Content Section: Intelligent Layout Switching */}
        <div className="flex-1 w-full text-xs">
          {/* CASE 1: Hematology (CBC + Differential White Cell Count) */}
          {isHematologyCbc ? (
            <div>
              {/* Main CBC Table */}
              <table className="w-full text-xs border-collapse mb-4">
                <thead>
                  <tr className="border-b-2 border-black">
                    <th className="py-1 px-2 text-left font-bold w-[28%]">Test</th>
                    <th className="py-1 px-2 text-left font-bold w-[22%]">Result</th>
                    <th className="py-1 px-2 text-left font-bold w-[25%]">Unit</th>
                    <th className="py-1 px-2 text-left font-bold w-[25%]">Ref.Range</th>
                  </tr>
                </thead>
                <tbody>
                  {mainCbcResults.length > 0 ? (
                    mainCbcResults.map((result, idx) => {
                      const abnormal = checkIsAbnormal(result);
                      const rawVal = result.value !== undefined && result.value !== null ? String(result.value).trim() : '-';
                      const cleanVal = rawVal.startsWith('*') ? rawVal.substring(1) : rawVal;

                      return (
                        <tr key={idx} className="border-b border-transparent">
                          <td className="py-0.5 px-2 font-bold text-black">
                            {result.test_parameter || result.test_name || `Test ${result.test_definition_id}`}
                          </td>
                          <td className="py-0.5 px-2">
                            <span className={abnormal ? 'font-bold' : 'font-normal'}>
                              {abnormal && <span className="font-bold select-none">*</span>}
                              <span>{cleanVal}</span>
                            </span>
                          </td>
                          <td className="py-0.5 px-2 font-mono text-[11px] text-black">
                            {result.unit || ''}
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {result.reference_range || (result.reference_low !== undefined && result.reference_high !== undefined
                              ? `${result.reference_low} - ${result.reference_high}`
                              : '')}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500 italic">
                        No hematology parameters recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Differential white cell Count Sub-section */}
              <div className="mt-3">
                <div className="font-bold italic underline text-xs mb-1">
                  Differential white cell Count
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="w-[20%]"></th>
                      <th colSpan={3} className="text-center font-bold pb-0.5">
                        Relative
                      </th>
                      <th colSpan={3} className="text-center font-bold pb-0.5">
                        Absolute
                      </th>
                    </tr>
                    <tr className="border-b border-black">
                      <th className="w-[20%]"></th>
                      <th className="text-left font-bold px-2 py-0.5 text-[11px] w-[13%]">Result</th>
                      <th className="text-left font-bold px-1 py-0.5 text-[11px] w-[7%]"></th>
                      <th className="text-left font-bold px-2 py-0.5 text-[11px] w-[20%]">Ref.Range</th>
                      <th className="text-left font-bold px-2 py-0.5 text-[11px] w-[13%]">Result</th>
                      <th className="text-left font-bold px-1 py-0.5 text-[11px] w-[7%]"></th>
                      <th className="text-left font-bold px-2 py-0.5 text-[11px] w-[20%]">Ref.Range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DIFFERENTIAL_ITEMS.map((diffItem) => {
                      const matched = differentialMap.get(diffItem.key);
                      const rawVal = matched?.value !== undefined ? String(matched.value).trim() : null;
                      const relNum = rawVal ? parseFloat(rawVal.replace(/[^0-9.]/g, '')) : null;

                      // Calculate absolute count if TLC is available: TLC * 1000 * (rel% / 100)
                      let absVal: string | number = '—';
                      if (matched?.absolute_value) {
                        absVal = matched.absolute_value;
                      } else if (relNum !== null && !isNaN(relNum) && tlcNum !== null) {
                        absVal = Math.round(tlcNum * 1000 * (relNum / 100));
                      }

                      const relDisplay = rawVal || (diffItem.key === 'basophils' ? '0' : '—');
                      const absDisplay = absVal !== '—' ? absVal : diffItem.key === 'basophils' ? '0' : '—';

                      return (
                        <tr key={diffItem.key} className="border-b border-transparent">
                          <td className="py-0.5 px-2 font-bold text-black">
                            {diffItem.name}
                          </td>
                          <td className="py-0.5 px-2 font-bold text-black">
                            {relDisplay}
                          </td>
                          <td className="py-0.5 px-1 font-mono text-[11px] text-black">
                            %
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {matched?.reference_range || diffItem.relativeRange}
                          </td>
                          <td className="py-0.5 px-2 font-bold text-black">
                            {absDisplay}
                          </td>
                          <td className="py-0.5 px-1 font-mono text-[11px] text-black">
                            /uL
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {diffItem.absoluteRange}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : isMicrobiology ? (
            /* CASE 2: Microbiology / Stool / Urine Analysis (No Unit Column) */
            <div className="space-y-3">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-black">
                    <th className="py-1 px-2 text-left font-bold w-[35%]">Test</th>
                    <th className="py-1 px-2 text-left font-bold w-[35%]">Result</th>
                    <th className="py-1 px-2 text-left font-bold w-[30%]">Ref.Range</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Physical Examination Group */}
                  {physicalGroup.length > 0 && (
                    <>
                      <tr>
                        <td colSpan={3} className="pt-2 pb-1 font-bold underline text-black">
                          Physical Examination
                        </td>
                      </tr>
                      {physicalGroup.map((r, i) => (
                        <tr key={`phys-${i}`} className="border-b border-transparent">
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.test_parameter || r.test_name}
                          </td>
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.value || '—'}
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {r.reference_range || ''}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* Microscopic Examination Group */}
                  {microscopicGroup.length > 0 && (
                    <>
                      <tr>
                        <td colSpan={3} className="pt-3 pb-1 font-bold underline text-black">
                          Microscopic Examination
                        </td>
                      </tr>
                      {microscopicGroup.map((r, i) => (
                        <tr key={`micro-${i}`} className="border-b border-transparent">
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.test_parameter || r.test_name}
                          </td>
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.value || '—'}
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {r.reference_range || ''}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* General / Other parameters */}
                  {generalMicroGroup.length > 0 && (
                    <>
                      {physicalGroup.length > 0 && microscopicGroup.length > 0 && (
                        <tr>
                          <td colSpan={3} className="pt-3 pb-1 font-bold underline text-black">
                            Other Findings
                          </td>
                        </tr>
                      )}
                      {generalMicroGroup.map((r, i) => (
                        <tr key={`gen-${i}`} className="border-b border-transparent">
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.test_parameter || r.test_name}
                          </td>
                          <td className="py-0.5 px-2 text-black font-medium">
                            {r.value || '—'}
                          </td>
                          <td className="py-0.5 px-2 text-black">
                            {r.reference_range || ''}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            /* CASE 3: Clinical Chemistry / Standard General Tests */
            <div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-black">
                    <th className="py-1 px-2 text-left font-bold w-[35%]">Test</th>
                    <th className="py-1 px-2 text-left font-bold w-[20%]">Result</th>
                    <th className="py-1 px-2 text-left font-bold w-[20%]">Unit</th>
                    <th className="py-1 px-2 text-left font-bold w-[25%]">Ref.Range</th>
                  </tr>
                </thead>
                <tbody>
                  {regularResults.length > 0 ? (
                    regularResults.map((result, idx) => {
                      const abnormal = checkIsAbnormal(result);
                      const rawVal = result.value !== undefined && result.value !== null ? String(result.value).trim() : '-';
                      const cleanVal = rawVal.startsWith('*') ? rawVal.substring(1) : rawVal;

                      return (
                        <tr key={idx} className="border-b border-transparent">
                          <td className="py-1 px-2 font-bold text-black">
                            {result.test_parameter || result.test_name || `Test ${result.test_definition_id}`}
                          </td>
                          <td className="py-1 px-2">
                            <span className={abnormal ? 'font-bold' : 'font-normal'}>
                              {abnormal && <span className="font-bold select-none">*</span>}
                              <span>{cleanVal}</span>
                            </span>
                          </td>
                          <td className="py-1 px-2 font-mono text-[11px] text-black">
                            {result.unit || ''}
                          </td>
                          <td className="py-1 px-2 text-black">
                            {result.reference_range || (result.reference_low !== undefined && result.reference_high !== undefined
                              ? `${result.reference_low} - ${result.reference_high}`
                              : '')}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500 italic">
                        No results available for this order.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Comments Section */}
          {clinicalComment && (
            <div className="mt-6 pt-3 text-xs text-black">
              <div className="font-bold mb-1">Comments :-</div>
              <p className="leading-relaxed pl-1" dir="auto">
                {clinicalComment}
              </p>

              {/* Doctor Authorization Sign-off if present */}
              {latestVer?.signed_by_name && (
                <div className="mt-3 pt-2 text-[11px] text-slate-700 flex justify-between items-center border-t border-slate-300">
                  <div>
                    <span className="font-bold">Authorized by: </span>
                    <span>{latestVer.signed_by_name}</span>
                    {latestVer.signed_by_title && <span> ({latestVer.signed_by_title})</span>}
                  </div>
                  {latestVer.signed_at && (
                    <div className="font-mono text-[10px]">
                      {safeFormatDate(latestVer.signed_at, 'dd-MM-yyyy HH:mm')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Page Footer */}
        <div className="mt-auto shrink-0 pt-4">
          <div className="text-center text-xs font-semibold text-black pb-1">
            Page 1 of 1
          </div>

          {/* Letterhead Pre-printed Clearance Zone */}
          {letterheadMode && (
            <div
              className="h-[20mm] print:h-[20mm] w-full shrink-0"
              aria-label="Reserved for Lab Pre-printed Footer"
            />
          )}
        </div>
      </div>
    );
  }
);

LabReportTemplate.displayName = 'LabReportTemplate';
export default LabReportTemplate;
