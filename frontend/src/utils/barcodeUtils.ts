/**
 * Barcode & Thermal Label Printer Utilities (ISO 15189:2022)
 * Supports standard thermal specimen label rolls (Zebra, TSC, Brother, Dymo, Godex)
 * and Zebra Programming Language (ZPL II) direct machine printing.
 */

export interface LabelPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  description: string;
  recommendedFor: string;
  isSheet?: boolean;
  sheetColumns?: number;
  sheetRows?: number;
}

export const LABEL_PRESETS: LabelPreset[] = [
  {
    id: 'tube-50-25',
    name: '50 × 25 mm (Standard Tube)',
    widthMm: 50,
    heightMm: 25,
    description: 'Standard 2" × 1" clinical specimen tube label',
    recommendedFor: 'BD Vacutainer, Greiner Bio-One, Standard blood tubes',
  },
  {
    id: 'tube-50-30',
    name: '50 × 30 mm (Extended Tube)',
    widthMm: 50,
    heightMm: 30,
    description: '2" × 1.2" extended container label',
    recommendedFor: 'Urine containers, Stool cups, Swab tubes',
  },
  {
    id: 'pediatric-40-20',
    name: '40 × 20 mm (Pediatric / Micro)',
    widthMm: 40,
    heightMm: 20,
    description: '1.6" × 0.8" compact microtainer label',
    recommendedFor: 'Pediatric capillary tubes, Microtainers, Eppendorf',
  },
  {
    id: 'cryo-30-15',
    name: '30 × 15 mm (Cryovial / Slide)',
    widthMm: 30,
    heightMm: 15,
    description: '1.2" × 0.6" mini cryo label',
    recommendedFor: 'Cryogenic storage vials, Histology glass slides',
  },
  {
    id: 'sheet-a4-24',
    name: 'A4 Sheet (24-up Labels)',
    widthMm: 70,
    heightMm: 37,
    description: 'Avery 3 × 8 standard A4 printable label sheet',
    recommendedFor: 'Standard desktop office laser / inkjet printers',
    isSheet: true,
    sheetColumns: 3,
    sheetRows: 8,
  },
];

export interface BarcodeLabelData {
  sampleId: string;
  patientId?: string;
  patientName?: string;
  patientNameAr?: string;
  collectionDate?: string;
  tubeType?: string;
  tubeColor?: string;
  department?: string;
  testCode?: string;
  orderId?: string;
}

export interface ZplOptions {
  dpi?: 203 | 300;
  copies?: number;
  preset?: LabelPreset;
}

/**
 * Generate client-side fallback accession barcode: SMP-YYYYMMDD-XXXX
 */
export const generateClientBarcode = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateStr = `${year}${month}${day}`;
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `SMP-${dateStr}-${randomSuffix}`;
};

/**
 * Generate native Zebra Programming Language (ZPL II) code.
 * Directly accepted by Zebra, TSC, Godex, Brother, and all ZPL-compatible thermal printers.
 */
export const generateZpl = (
  items: BarcodeLabelData[],
  options: ZplOptions = {}
): string => {
  const dpi = options.dpi || 203;
  const copies = options.copies || 1;
  const preset = options.preset || LABEL_PRESETS[0];

  // Dots per mm: 203 DPI = 8 dots/mm, 300 DPI = 11.81 dots/mm (~12)
  const dotsPerMm = dpi === 300 ? 12 : 8;
  const widthDots = Math.round(preset.widthMm * dotsPerMm);
  const heightDots = Math.round(preset.heightMm * dotsPerMm);

  const zplCommands: string[] = [];

  items.forEach((item) => {
    // Sanitize values for ZPL ASCII text
    const cleanSampleId = (item.sampleId || '').replace(/[\^\~]/g, '');
    const cleanPatient = (item.patientName || item.patientNameAr || 'ANONYMOUS').replace(/[\^\~]/g, '').substring(0, 24);
    const cleanMrn = (item.patientId || '').replace(/[\^\~]/g, '').substring(0, 16);
    const cleanDate = (item.collectionDate || new Date().toISOString().substring(0, 16).replace('T', ' ')).replace(/[\^\~]/g, '');
    const cleanDept = (item.department || item.tubeType || 'LAB SPECIMEN').replace(/[\^\~]/g, '').substring(0, 20);

    // Dynamic bar height based on label height
    const barcodeHeight = heightDots > 220 ? 60 : (heightDots > 160 ? 45 : 30);

    let zpl = `^XA\n`;
    zpl += `^PW${widthDots}\n`;
    zpl += `^LL${heightDots}\n`;
    zpl += `^PON\n`;
    zpl += `^LH0,0\n`;

    if (preset.id === 'cryo-30-15') {
      // Compact Cryo label: Barcode on left or top, minimal text
      zpl += `^FO10,8^A0N,16,16^FD${cleanSampleId}^FS\n`;
      zpl += `^FO10,28^BY1,2,${barcodeHeight}^BCN,${barcodeHeight},N,N,N^FD${cleanSampleId}^FS\n`;
      zpl += `^FO10,${barcodeHeight + 34}^A0N,14,14^FD${cleanPatient} (${cleanMrn})^FS\n`;
    } else if (preset.id === 'pediatric-40-20') {
      // 40x20mm Pediatric label
      zpl += `^FO12,8^A0N,18,18^FD${cleanPatient}^FS\n`;
      zpl += `^FO12,28^A0N,14,14^FDID:${cleanMrn} ${cleanDate.substring(5, 16)}^FS\n`;
      zpl += `^FO12,46^BY1,2,${barcodeHeight}^BCN,${barcodeHeight},Y,N,N^FD${cleanSampleId}^FS\n`;
      zpl += `^FO12,${barcodeHeight + 68}^A0N,14,14^FD${cleanDept}^FS\n`;
    } else {
      // Standard 50x25mm / 50x30mm Tube Label
      zpl += `^FO15,10^A0N,22,20^FD${cleanPatient}^FS\n`;
      zpl += `^FO15,34^A0N,16,16^FDMRN: ${cleanMrn}   ${cleanDate.substring(0, 16)}^FS\n`;
      zpl += `^FO15,54^BY2,3,${barcodeHeight}^BCN,${barcodeHeight},Y,N,N^FD${cleanSampleId}^FS\n`;
      const bottomY = heightDots > 210 ? 152 : 138;
      zpl += `^FO15,${bottomY}^A0N,16,16^FD${cleanDept} ${item.testCode ? `[${item.testCode}]` : ''}^FS\n`;
      zpl += `^FO15,${bottomY + 22}^A0N,13,13^FDISIS LAB LIMS - ISO 15189^FS\n`;
    }

    if (copies > 1) {
      zpl += `^PQ${copies}\n`;
    }

    zpl += `^XZ\n`;
    zplCommands.push(zpl);
  });

  return zplCommands.join('\n');
};

/**
 * Trigger download of raw ZPL file for thermal printer spoolers.
 */
export const downloadZplFile = (filename: string, content: string): void => {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.zpl') ? filename : `${filename}.zpl`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
