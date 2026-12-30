import { jsPDF } from 'jspdf';
import type { HubState, MedicalRecord } from '../types/lazuverse';

export interface McuPdfPayload {
  hub: HubState;
  yearLabel: string;
  selectedYear: 'ALL' | number;
  exportedDateLabel: string;
  mcuRecords: MedicalRecord[];
  routineRecords: MedicalRecord[];
  illnessRecords: MedicalRecord[];
  legacyBiomarkers: MedicalRecord[];
  latestWeightKg?: number;
  latestWaistCm?: number;
  latestBp?: string;
  latestRoutineDate?: string;
  computedBmi?: string;
}

const fmtDate = (iso?: string): string => {
  if (!iso) return '-';
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const fmtNum = (val?: number): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '-';
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
};

export function downloadMcuExecutivePdf(payload: McuPdfPayload): void {
  const {
    hub,
    yearLabel,
    selectedYear,
    exportedDateLabel,
    mcuRecords,
    illnessRecords,
    legacyBiomarkers,
    latestWeightKg,
    latestWaistCm,
    latestBp,
    latestRoutineDate,
    computedBmi,
  } = payload;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 18) {
      doc.addPage();
      y = 18;
    }
  };

  // Colors (matching LAZUverse executive slate/indigo + emerald/crimson palette)
  const primary = [67, 74, 119] as const; // #434A77
  const primaryLight = [238, 240, 250] as const;
  const surface = [248, 249, 252] as const;
  const border = [214, 218, 232] as const;
  const ink = [27, 27, 31] as const;
  const muted = [92, 96, 112] as const;
  const success = [15, 118, 87] as const; // #0F7657
  const successBg = [217, 244, 234] as const;
  const danger = [186, 26, 26] as const; // #BA1A1A
  const dangerBg = [255, 218, 214] as const;
  const amber = [112, 92, 29] as const;
  const amberBg = [252, 240, 200] as const;

  const totalMcu = mcuRecords.length;
  const normalCount = mcuRecords.filter((r) => r.status === 'Normal').length;
  const abnormalRecords = mcuRecords.filter((r) => r.status === 'Abnormal');
  const abnormalCount = abnormalRecords.length;
  const normalPct = totalMcu > 0 ? Math.round((normalCount / totalMcu) * 100) : 0;

  // ── Header Banner ──
  doc.setFillColor(...primary);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setFillColor(92, 100, 152);
  doc.rect(0, 35, pageW, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('MCU EXECUTIVE SUMMARY REPORT', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(224, 228, 248);
  doc.text(`LAZUMed Clinical Health Overview  |  Periode: ${yearLabel}`, margin, 23);
  doc.text(
    `Pasien: ${hub.displayName && hub.displayName !== '-' ? hub.displayName : 'Pengguna'}  |  Tanggal Cetak: ${exportedDateLabel}`,
    margin,
    29
  );

  // Status badge on top-right
  const overallStatus =
    totalMcu === 0 ? 'BELUM ADA DATA' : abnormalCount > 0 ? 'PERLU PERHATIAN' : 'KONDISI NORMAL';
  const badgeRgb = totalMcu === 0 ? [220, 224, 238] : abnormalCount > 0 ? dangerBg : successBg;
  const badgeTextRgb = totalMcu === 0 ? primary : abnormalCount > 0 ? danger : success;
  doc.setFillColor(badgeRgb[0], badgeRgb[1], badgeRgb[2]);
  doc.roundedRect(pageW - margin - 42, 11, 42, 10, 3, 3, 'F');
  doc.setTextColor(badgeTextRgb[0], badgeTextRgb[1], badgeTextRgb[2]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(overallStatus, pageW - margin - 21, 17.5, { align: 'center' });

  y = 46;

  // ── Section 1: Clinical Vitals Profile ──
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Profil & Clinical Vitals Terakhir', margin, y);
  y += 3.5;

  const vitalCells = [
    { label: 'Usia', value: hub.age ? `${hub.age} tahun` : '-' },
    { label: 'Jenis Kelamin', value: hub.gender || '-' },
    { label: 'Tinggi Badan', value: hub.heightCm ? `${fmtNum(hub.heightCm)} cm` : '-' },
    { label: 'Berat Badan', value: latestWeightKg ? `${fmtNum(latestWeightKg)} kg` : '-' },
    { label: 'Lingkar Pinggang', value: latestWaistCm ? `${fmtNum(latestWaistCm)} cm` : '-' },
    {
      label: 'Tekanan Darah',
      value: latestBp && latestBp !== '-' ? latestBp : '-',
    },
  ];

  const cellW = contentW / 3;
  const cellH = 14;
  doc.setFillColor(...surface);
  doc.setDrawColor(...border);
  doc.roundedRect(margin, y, contentW, cellH * 2 + 2, 2.5, 2.5, 'FD');

  vitalCells.forEach((cell, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = margin + col * cellW + 4;
    const cy = y + row * cellH + 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text(cell.label, cx, cy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...ink);
    doc.text(cell.value, cx, cy + 5.5);
  });

  y += cellH * 2 + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  const vitalFootnote = [
    computedBmi ? `IMT / BMI: ${computedBmi} kg/m²` : null,
    latestRoutineDate ? `Pembaruan cek rutin terakhir: ${fmtDate(latestRoutineDate)}` : null,
  ]
    .filter(Boolean)
    .join('   •   ');
  if (vitalFootnote) {
    doc.text(vitalFootnote, margin, y);
    y += 5;
  } else {
    y += 2;
  }

  // ── Section 2: Executive KPI Cards ──
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Ringkasan Eksekutif Hasil MCU', margin, y);
  y += 4;

  const kpis = [
    {
      label: 'Total Pemeriksaan',
      value: `${totalMcu}`,
      bg: primaryLight,
      fg: primary,
    },
    {
      label: 'Hasil Normal',
      value: `${normalCount}`,
      bg: successBg,
      fg: success,
    },
    {
      label: 'Hasil Abnormal',
      value: `${abnormalCount}`,
      bg: abnormalCount > 0 ? dangerBg : surface,
      fg: abnormalCount > 0 ? danger : muted,
    },
    {
      label: 'Tingkat Normal',
      value: totalMcu > 0 ? `${normalPct}%` : '-',
      bg: totalMcu === 0 ? surface : normalPct >= 80 ? successBg : amberBg,
      fg: totalMcu === 0 ? muted : normalPct >= 80 ? success : amber,
    },
  ];
  const kpiGap = 3.5;
  const kpiW = (contentW - kpiGap * 3) / 4;
  kpis.forEach((k, i) => {
    const kx = margin + i * (kpiW + kpiGap);
    doc.setFillColor(k.bg[0], k.bg[1], k.bg[2]);
    doc.roundedRect(kx, y, kpiW, 18, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(k.fg[0], k.fg[1], k.fg[2]);
    doc.text(k.label, kx + 3.5, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(k.value, kx + 3.5, y + 13.5);
  });
  y += 25;

  // ── Section 3: Visual Chart (Hasil vs Standar) ──
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('3. Grafik Perbandingan Hasil MCU vs Batas Standar', margin, y);
  y += 4;

  const chartItems = mcuRecords
    .filter((r) => typeof r.resultValue === 'number' && typeof r.standardValue === 'number' && r.standardValue > 0)
    .slice(0, 12);
  if (chartItems.length === 0) {
    doc.setFillColor(...surface);
    doc.setDrawColor(...border);
    doc.roundedRect(margin, y, contentW, 20, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text('Belum ada data hasil MCU untuk ditampilkan pada grafik periode ini.', margin + 6, y + 12);
    y += 27;
  } else {
    const chartH = Math.max(46, Math.min(82, chartItems.length * 8 + 20));
    ensureSpace(chartH + 10);

    doc.setFillColor(...surface);
    doc.setDrawColor(...border);
    doc.roundedRect(margin, y, contentW, chartH, 2.5, 2.5, 'FD');

    // Legend
    const legY = y + 6.5;
    doc.setFillColor(...success);
    doc.rect(margin + 5, legY - 2.3, 3.2, 3.2, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...muted);
    doc.text('Normal (<= Standar)', margin + 9.5, legY);

    doc.setFillColor(...danger);
    doc.rect(margin + 42, legY - 2.3, 3.2, 3.2, 'F');
    doc.text('Abnormal (> Standar)', margin + 46.5, legY);

    doc.setFillColor(160, 166, 188);
    doc.rect(margin + 82, legY - 2.3, 3.2, 3.2, 'F');
    doc.text('Batas Standar', margin + 86.5, legY);

    // Normalized horizontal bar chart (100% = Standar marker line, clamped at 150%)
    const plotX = margin + 46;
    const plotW = contentW - 76;
    const plotTop = y + 12;
    const rowH = (chartH - 17) / chartItems.length;
    const stdLineX = plotX + (plotW * 100) / 150;

    // Reference vertical line at 100% of Standard
    doc.setDrawColor(...primary);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.setLineWidth(0.35);
    doc.line(stdLineX, plotTop - 1, stdLineX, plotTop + chartItems.length * rowH);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...primary);
    doc.text('100% Standar', stdLineX, plotTop - 1.8, { align: 'center' });

    chartItems.forEach((item, idx) => {
      const ry = plotTop + idx * rowH;
      const resVal = item.resultValue ?? 0;
      const stdVal = item.standardValue && item.standardValue > 0 ? item.standardValue : 1;
      const ratioPct = Math.min(150, (resVal / stdVal) * 100);
      const barW = Math.max(1.5, (ratioPct / 150) * plotW);
      const isAbnormal = item.status === 'Abnormal';

      // Test name (truncated nicely)
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...ink);
      const label = item.title.length > 24 ? `${item.title.slice(0, 23)}…` : item.title;
      doc.text(label, margin + 4, ry + rowH * 0.62);

      // Track background
      const barY = ry + Math.max(0.8, (rowH - 3.6) / 2);
      const barH = Math.min(3.6, rowH - 1.6);
      doc.setFillColor(232, 235, 244);
      doc.roundedRect(plotX, barY, plotW, barH, 1, 1, 'F');

      // Value bar
      if (isAbnormal) {
        doc.setFillColor(...danger);
      } else {
        doc.setFillColor(...success);
      }
      doc.roundedRect(plotX, barY, barW, barH, 1, 1, 'F');

      // Value text on right
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(isAbnormal ? danger[0] : success[0], isAbnormal ? danger[1] : success[1], isAbnormal ? danger[2] : success[2]);
      const unitStr = item.unit ? ` ${item.unit}` : '';
      doc.text(
        `${fmtNum(resVal)}/${fmtNum(stdVal)}${unitStr}`,
        plotX + plotW + 2,
        ry + rowH * 0.62
      );
    });

    y += chartH + 7;
  }

  // ── Section 4: Detail Tabel Hasil MCU ──
  ensureSpace(26);
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`4. Detail Hasil Pemeriksaan MCU (${totalMcu})`, margin, y);
  y += 4;

  if (mcuRecords.length === 0 && legacyBiomarkers.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...muted);
    doc.text('Belum ada pemeriksaan MCU tercatat pada periode ini.', margin, y + 4);
    y += 10;
  } else {
    // Table Header
    const colX = [margin, margin + 26, margin + 90, margin + 116, margin + 144];
    doc.setFillColor(...primaryLight);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...primary);
    doc.text('Tanggal', colX[0] + 2, y + 5);
    doc.text('Jenis Tes / Cek', colX[1] + 2, y + 5);
    doc.text('Hasil', colX[2] + 2, y + 5);
    doc.text('Standar', colX[3] + 2, y + 5);
    doc.text('Status', colX[4] + 2, y + 5);
    y += 7.5;

    mcuRecords.forEach((rec, i) => {
      ensureSpace(8);
      if (i % 2 === 1) {
        doc.setFillColor(250, 251, 253);
        doc.rect(margin, y, contentW, 7, 'F');
      }
      doc.setDrawColor(232, 235, 242);
      doc.line(margin, y + 7, margin + contentW, y + 7);

      const unitStr = rec.unit ? ` ${rec.unit}` : '';
      const isAbnormal = rec.status === 'Abnormal';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...muted);
      doc.text(fmtDate(rec.recordDate), colX[0] + 2, y + 4.8);

      doc.setTextColor(...ink);
      const tTitle = rec.title.length > 35 ? `${rec.title.slice(0, 34)}…` : rec.title;
      doc.text(tTitle, colX[1] + 2, y + 4.8);

      const hasNum =
        typeof rec.resultValue === 'number' && typeof rec.standardValue === 'number';
      doc.setFont('helvetica', 'bold');
      if (hasNum) {
        doc.text(`${fmtNum(rec.resultValue)}${unitStr}`, colX[2] + 2, y + 4.8);
      } else {
        const txt = rec.details.length > 16 ? `${rec.details.slice(0, 15)}…` : rec.details;
        doc.text(txt, colX[2] + 2, y + 4.8);
      }

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...muted);
      doc.text(hasNum ? `<= ${fmtNum(rec.standardValue)}${unitStr}` : '-', colX[3] + 2, y + 4.8);

      doc.setFillColor(
        isAbnormal ? dangerBg[0] : successBg[0],
        isAbnormal ? dangerBg[1] : successBg[1],
        isAbnormal ? dangerBg[2] : successBg[2]
      );
      doc.roundedRect(colX[4] + 2, y + 1.4, 24, 4.4, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(
        isAbnormal ? danger[0] : success[0],
        isAbnormal ? danger[1] : success[1],
        isAbnormal ? danger[2] : success[2]
      );
      doc.text(rec.status, colX[4] + 14, y + 4.6, { align: 'center' });
      y += 7;
    });
    y += 5;
  }

  // ── Section 5: Auto Executive Summary Conclusion ──
  ensureSpace(36);
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('5. Kesimpulan & Rekomendasi Otomatis', margin, y);
  y += 4;

  const conclusionLines: string[] = [];
  if (totalMcu === 0) {
    conclusionLines.push(
      'Belum terdapat hasil pemeriksaan MCU yang dimasukkan pada periode ini. Silakan input hasil MCU (tanggal, jenis tes, hasil, dan standar) untuk mendapatkan analisis otomatis serta pemantauan tren kesehatan.'
    );
  } else if (abnormalCount === 0) {
    conclusionLines.push(
      `Seluruh ${totalMcu} parameter pemeriksaan MCU pada periode ${yearLabel} berada dalam batas standar normal (${normalPct}%). Pertahankan pola makan seimbang, aktivitas fisik teratur, hidrasi yang cukup, serta jadwalkan pemeriksaan rutin berkala.`
    );
  } else {
    conclusionLines.push(
      `Dari total ${totalMcu} pemeriksaan MCU pada periode ${yearLabel}, sebanyak ${normalCount} parameter (${normalPct}%) berada pada kategori Normal dan ${abnormalCount} parameter berada di atas batas standar (Abnormal) sehingga memerlukan perhatian lebih lanjut.`
    );
    const abnormalDetailList = abnormalRecords.map((r) => {
      const unitStr = r.unit ? ` ${r.unit}` : '';
      if (typeof r.resultValue === 'number' && typeof r.standardValue === 'number' && r.standardValue > 0) {
        const diffPct = Math.round(((r.resultValue - r.standardValue) / r.standardValue) * 100);
        return `• ${r.title}: ${fmtNum(r.resultValue)}${unitStr} (Standar <= ${fmtNum(r.standardValue)}${unitStr}${diffPct > 0 ? `, +${diffPct}% di atas batas` : ''})`;
      }
      return `• ${r.title}: ${r.details} (${r.status})`;
    });
    conclusionLines.push(...abnormalDetailList);
    conclusionLines.push(
      'Rekomendasi: Konsultasikan parameter Abnormal di atas dengan dokter untuk evaluasi lanjutan, penyesuaian pola makan/olahraga, serta pemeriksaan ulang sesuai arahan tenaga medis.'
    );
  }

  const wrappedConclusion: string[] = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  conclusionLines.forEach((line) => {
    const parts = doc.splitTextToSize(line, contentW - 10) as string[];
    wrappedConclusion.push(...parts);
  });
  const boxH = Math.max(18, wrappedConclusion.length * 4.4 + 8);
  ensureSpace(boxH + 6);

  const boxFill: readonly [number, number, number] =
    abnormalCount > 0 ? [255, 245, 244] : primaryLight;
  const boxStroke: readonly [number, number, number] =
    abnormalCount > 0 ? [242, 184, 181] : border;
  doc.setFillColor(boxFill[0], boxFill[1], boxFill[2]);
  doc.setDrawColor(boxStroke[0], boxStroke[1], boxStroke[2]);
  doc.roundedRect(margin, y, contentW, boxH, 2.5, 2.5, 'FD');

  doc.setTextColor(...ink);
  let cy = y + 6;
  wrappedConclusion.forEach((line) => {
    doc.text(line, margin + 5, cy);
    cy += 4.4;
  });
  y += boxH + 7;

  // ── Section 6: Medical Record Penyakit Lain (if any) ──
  if (illnessRecords.length > 0) {
    ensureSpace(22);
    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`6. Riwayat Medical Record Penyakit Lain (${illnessRecords.length})`, margin, y);
    y += 4;

    const ix = [margin, margin + 26, margin + 78, margin + 144];
    doc.setFillColor(...primaryLight);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...primary);
    doc.text('Tanggal', ix[0] + 2, y + 4.8);
    doc.text('Keluhan', ix[1] + 2, y + 4.8);
    doc.text('Hasil Diagnosa', ix[2] + 2, y + 4.8);
    doc.text('Status', ix[3] + 2, y + 4.8);
    y += 7;

    illnessRecords.forEach((ill, idx) => {
      ensureSpace(8);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 251, 253);
        doc.rect(margin, y, contentW, 7, 'F');
      }
      doc.setDrawColor(232, 235, 242);
      doc.line(margin, y + 7, margin + contentW, y + 7);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...muted);
      doc.text(fmtDate(ill.recordDate), ix[0] + 2, y + 4.8);

      doc.setTextColor(...ink);
      const keluhan = (ill.complaint || ill.title || '-').slice(0, 30);
      const diag = (ill.diagnosis || ill.details || '-').slice(0, 36);
      doc.text(keluhan, ix[1] + 2, y + 4.8);
      doc.text(diag, ix[2] + 2, y + 4.8);

      const isInap = ill.status === 'Rawat Inap';
      doc.setFillColor(
        isInap ? dangerBg[0] : amberBg[0],
        isInap ? dangerBg[1] : amberBg[1],
        isInap ? dangerBg[2] : amberBg[2]
      );
      doc.roundedRect(ix[3] + 2, y + 1.4, 28, 4.4, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(
        isInap ? danger[0] : amber[0],
        isInap ? danger[1] : amber[1],
        isInap ? danger[2] : amber[2]
      );
      doc.text(ill.status, ix[3] + 16, y + 4.6, { align: 'center' });
      y += 7;
    });
  }

  // ── Footer Disclaimer on every page ──
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...muted);
    doc.text(
      'Catatan: Laporan ini merupakan ringkasan otomatis dari catatan pribadi LAZUMed dan tidak menggantikan diagnosis medis profesional.',
      margin,
      pageH - 8
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  const filename =
    selectedYear === 'ALL'
      ? 'LAZUMed_MCU_Executive_Summary_All.pdf'
      : `LAZUMed_MCU_Executive_Summary_${selectedYear}.pdf`;
  doc.save(filename);
}
