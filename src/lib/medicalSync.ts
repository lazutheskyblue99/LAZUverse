import type { MedicalRecord, MedicalStatus } from '../types/lazuverse';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  januari: '01',
  feb: '02',
  february: '02',
  februari: '02',
  mar: '03',
  march: '03',
  maret: '03',
  apr: '04',
  april: '04',
  may: '05',
  mei: '05',
  jun: '06',
  june: '06',
  juni: '06',
  jul: '07',
  july: '07',
  juli: '07',
  aug: '08',
  august: '08',
  agustus: '08',
  agu: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  okt: '10',
  oktober: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
  des: '12',
  desember: '12',
};

export function parseFlexibleDateFromText(text: string): string | undefined {
  if (!text) return undefined;
  // Already ISO YYYY-MM-DD
  const isoMatch = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  // "Dec 04, 2026" or "Des 4, 2026"
  const mdyMatch = /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/.exec(text);
  if (mdyMatch) {
    const mm = MONTH_MAP[mdyMatch[1].toLowerCase()];
    if (mm) {
      return `${mdyMatch[3]}-${mm}-${mdyMatch[2].padStart(2, '0')}`;
    }
  }

  // "04 Dec 2026" or "4 Des 2026"
  const dmyMatch = /\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/.exec(text);
  if (dmyMatch) {
    const mm = MONTH_MAP[dmyMatch[2].toLowerCase()];
    if (mm) {
      return `${dmyMatch[3]}-${mm}-${dmyMatch[1].padStart(2, '0')}`;
    }
  }
  return undefined;
}

export function stripTrailingDate(details: string): string {
  return details
    .replace(/\s*·\s*[A-Za-z]{3,9}\s+\d{1,2},?\s+20\d{2}\s*$/i, '')
    .replace(/\s*·\s*\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2}\s*$/i, '')
    .replace(/\s*·\s*20\d{2}-\d{2}-\d{2}\s*$/i, '')
    .trim();
}

export function parseLocaleNumber(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

export interface NormalizedMcuRecord {
  raw: MedicalRecord;
  isLegacy: boolean;
  recordDate?: string;
  resultValue?: number;
  standardValue?: number;
  comparison: 'max' | 'min' | 'none';
  unit: string;
  textResult: string;
  status: MedicalStatus;
  canChart: boolean;
}

/**
 * Normalizes both new structured `category === 'mcu'` records and legacy
 * `category === 'biomarker'` (non-vital_signs / non-ecg_heart) records so that
 * existing data entered prior to the LAZUMed redesign is automatically synced
 * into the chart, summary, PDF report, and edit forms without losing details.
 */
export function normalizeMcuRecord(rec: MedicalRecord): NormalizedMcuRecord {
  const isLegacy = rec.category !== 'mcu';
  const recordDate = rec.recordDate || parseFlexibleDateFromText(rec.details);
  const cleanDetails = stripTrailingDate(rec.details);

  // If already structured with numeric result & standard
  if (typeof rec.resultValue === 'number' && typeof rec.standardValue === 'number') {
    const autoStatus: MedicalStatus =
      rec.resultValue > rec.standardValue ? 'Abnormal' : 'Normal';
    return {
      raw: rec,
      isLegacy,
      recordDate,
      resultValue: rec.resultValue,
      standardValue: rec.standardValue,
      comparison: 'max',
      unit: rec.unit || '',
      textResult: `${rec.resultValue}${rec.unit ? ` ${rec.unit}` : ''}`,
      status: autoStatus,
      canChart: true,
    };
  }

  // Parse legacy patterns like:
  // "18 (< 37)", "20 (<40)", "80 (< 126 mg/dL)", "204 (< 200 mg/dL)"
  const ltMatch = /^(\d+(?:[.,]\d+)?)\s*\(\s*<=?\s*(\d+(?:[.,]\d+)?)\s*([^)]*)\)/.exec(cleanDetails);
  if (ltMatch) {
    const res = parseLocaleNumber(ltMatch[1]);
    const std = parseLocaleNumber(ltMatch[2]);
    const unit = (ltMatch[3] || '').trim();
    if (res !== undefined && std !== undefined) {
      return {
        raw: rec,
        isLegacy,
        recordDate,
        resultValue: res,
        standardValue: std,
        comparison: 'max',
        unit,
        textResult: `${res}${unit ? ` ${unit}` : ''}`,
        status: res > std ? 'Abnormal' : 'Normal',
        canChart: true,
      };
    }
  }

  // Parse legacy lower-bound patterns like "118.4 (> 90 mL/min/1.73m2)"
  const gtMatch = /^(\d+(?:[.,]\d+)?)\s*\(\s*>=?\s*(\d+(?:[.,]\d+)?)\s*([^)]*)\)/.exec(cleanDetails);
  if (gtMatch) {
    const res = parseLocaleNumber(gtMatch[1]);
    const std = parseLocaleNumber(gtMatch[2]);
    const unit = (gtMatch[3] || '').trim();
    if (res !== undefined && std !== undefined) {
      return {
        raw: rec,
        isLegacy,
        recordDate,
        resultValue: res,
        standardValue: std,
        comparison: 'min',
        unit,
        textResult: `${res}${unit ? ` ${unit}` : ''}`,
        status: res < std ? 'Abnormal' : 'Normal',
        canChart: true,
      };
    }
  }

  // Parse legacy range patterns like "0.77 (0.70 - 1.30)", "17 (17 - 43 mg/dL)"
  const rangeMatch =
    /^(\d+(?:[.,]\d+)?)\s*\(\s*(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*([^)]*)\)/.exec(
      cleanDetails
    );
  if (rangeMatch) {
    const res = parseLocaleNumber(rangeMatch[1]);
    const minVal = parseLocaleNumber(rangeMatch[2]);
    const maxVal = parseLocaleNumber(rangeMatch[3]);
    const unit = (rangeMatch[4] || '').trim();
    if (res !== undefined && minVal !== undefined && maxVal !== undefined) {
      const isOut = res < minVal || res > maxVal;
      return {
        raw: rec,
        isLegacy,
        recordDate,
        resultValue: res,
        standardValue: maxVal,
        comparison: 'max',
        unit,
        textResult: `${res}${unit ? ` ${unit}` : ''}`,
        status: isOut ? 'Abnormal' : 'Normal',
        canChart: true,
      };
    }
  }

  // Qualitative / non-numeric (e.g., "Normal", "6/90", "140/90 (...)", "Stress Ringan")
  const normalizedStatus: MedicalStatus =
    rec.status === 'Borderline' ? 'Abnormal' : rec.status;
  return {
    raw: rec,
    isLegacy,
    recordDate,
    comparison: 'none',
    unit: rec.unit || '',
    textResult: cleanDetails || rec.details,
    status: normalizedStatus,
    canChart: false,
  };
}

export interface LegacyVitalFallback {
  weightKg?: number;
  waistCm?: number;
  bloodPressure?: string;
  weightRecord?: MedicalRecord;
  waistRecord?: MedicalRecord;
  bpRecord?: MedicalRecord;
  otherVitalRecords: MedicalRecord[];
}

export function extractLegacyVitals(records: MedicalRecord[]): LegacyVitalFallback {
  const vitalRows = records.filter(
    (r) => r.category === 'biomarker' && r.icon === 'vital_signs'
  );
  let weightKg: number | undefined;
  let waistCm: number | undefined;
  let bloodPressure: string | undefined;
  let weightRecord: MedicalRecord | undefined;
  let waistRecord: MedicalRecord | undefined;
  let bpRecord: MedicalRecord | undefined;
  const otherVitalRecords: MedicalRecord[] = [];

  for (const row of vitalRows) {
    const titleLow = row.title.toLowerCase();
    const rawVal = row.details.trim();
    if (!rawVal || rawVal === '-') {
      otherVitalRecords.push(row);
      continue;
    }
    if (titleLow.includes('berat') || titleLow.includes('weight')) {
      const parsed = parseLocaleNumber(rawVal.replace(/kg/gi, '').trim());
      if (parsed !== undefined && weightKg === undefined) {
        weightKg = parsed;
        weightRecord = row;
      } else {
        otherVitalRecords.push(row);
      }
    } else if (titleLow.includes('pinggang') || titleLow.includes('waist')) {
      const parsed = parseLocaleNumber(rawVal.replace(/cm/gi, '').trim());
      if (parsed !== undefined && waistCm === undefined) {
        waistCm = parsed;
        waistRecord = row;
      } else {
        otherVitalRecords.push(row);
      }
    } else if (titleLow.includes('tekanan') || titleLow.includes('blood pressure') || titleLow === 'bp') {
      if (!bloodPressure) {
        bloodPressure = /mmhg/i.test(rawVal) ? rawVal : `${rawVal} mmHg`;
        bpRecord = row;
      } else {
        otherVitalRecords.push(row);
      }
    } else {
      otherVitalRecords.push(row);
    }
  }

  return {
    weightKg,
    waistCm,
    bloodPressure,
    weightRecord,
    waistRecord,
    bpRecord,
    otherVitalRecords,
  };
}
