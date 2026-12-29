export interface ExcelColumn<T> {
  header: string;
  value: (row: T, index: number) => string | number;
}

const textEncoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: { name: string; content: string }[]): Uint8Array {
  const files = entries.map((e) => {
    const nameBytes = textEncoder.encode(e.name);
    const dataBytes = textEncoder.encode(e.content);
    return {
      nameBytes,
      dataBytes,
      crc: crc32(dataBytes),
      offset: 0,
    };
  });

  const localParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    f.offset = offset;
    const header = new Uint8Array(30 + f.nameBytes.length);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8 filename encoding
    dv.setUint16(8, 0, true); // Store (uncompressed)
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0x5421, true);
    dv.setUint32(14, f.crc, true);
    dv.setUint32(18, f.dataBytes.length, true);
    dv.setUint32(22, f.dataBytes.length, true);
    dv.setUint16(26, f.nameBytes.length, true);
    dv.setUint16(28, 0, true);
    header.set(f.nameBytes, 30);

    localParts.push(header, f.dataBytes);
    offset += header.length + f.dataBytes.length;
  }

  const centralParts: Uint8Array[] = [];
  let cdSize = 0;

  for (const f of files) {
    const cd = new Uint8Array(46 + f.nameBytes.length);
    const dv = new DataView(cd.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint16(14, 0x5421, true);
    dv.setUint32(16, f.crc, true);
    dv.setUint32(20, f.dataBytes.length, true);
    dv.setUint32(24, f.dataBytes.length, true);
    dv.setUint16(28, f.nameBytes.length, true);
    dv.setUint16(30, 0, true);
    dv.setUint16(32, 0, true);
    dv.setUint16(34, 0, true);
    dv.setUint16(36, 0, true);
    dv.setUint32(38, 0, true);
    dv.setUint32(42, f.offset, true);
    cd.set(f.nameBytes, 46);

    centralParts.push(cd);
    cdSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  const eocdDv = new DataView(eocd.buffer);
  eocdDv.setUint32(0, 0x06054b50, true);
  eocdDv.setUint16(4, 0, true);
  eocdDv.setUint16(6, 0, true);
  eocdDv.setUint16(8, files.length, true);
  eocdDv.setUint16(10, files.length, true);
  eocdDv.setUint32(12, cdSize, true);
  eocdDv.setUint32(16, offset, true);
  eocdDv.setUint16(20, 0, true);

  const totalSize = offset + cdSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    output.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    output.set(part, pos);
    pos += part.length;
  }
  output.set(eocd, pos);
  return output;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetters(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

interface SheetRowSpec {
  values: (string | number)[];
  styleIndex?: 0 | 1 | 2;
}

function buildWorksheetXml(rows: SheetRowSpec[]): string {
  const maxCols = rows.reduce((max, r) => Math.max(max, r.values.length), 1);
  const widths = new Array<number>(maxCols).fill(12);

  rows.forEach((r) => {
    r.values.forEach((val, idx) => {
      const len = val == null ? 0 : String(val).length + 3;
      if (len > widths[idx]) {
        widths[idx] = Math.min(len, 42);
      }
    });
  });

  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const rowsXml = rows
    .map((r, rIdx) => {
      const rowNum = rIdx + 1;
      const style = r.styleIndex ?? 0;
      const cellsXml = r.values
        .map((val, cIdx) => {
          const ref = `${colLetters(cIdx)}${rowNum}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" t="n" s="${style}"><v>${val}</v></c>`;
          }
          const str = val == null ? '' : String(val);
          return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

function buildXlsxBytes(sheetName: string, rows: SheetRowSpec[]): Uint8Array {
  const safeSheet = escapeXml(sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, '_') || 'Report');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheet}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

  return buildZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: buildWorksheetXml(rows) },
  ]);
}

function triggerXlsxDownload(filename: string, bytes: Uint8Array): void {
  const safeFile = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToExcel<T>(
  filename: string,
  sheetName: string,
  rows: T[],
  columns: ExcelColumn<T>[],
  summaryRow?: Record<string, string | number>
): void {
  const sheetRows: SheetRowSpec[] = [
    { values: columns.map((c) => c.header), styleIndex: 1 },
    ...rows.map((row, idx) => ({
      values: columns.map((col) => col.value(row, idx)),
      styleIndex: 0 as const,
    })),
  ];

  if (summaryRow) {
    sheetRows.push({
      values: columns.map((col) => summaryRow[col.header] ?? ''),
      styleIndex: 1,
    });
  }

  const bytes = buildXlsxBytes(sheetName || 'Report', sheetRows);
  triggerXlsxDownload(filename, bytes);
}

export interface StatementExcelMeta {
  hospitalName: string;
  hospitalAddress: string;
  hospitalPhone?: string;
  statementTitle: string;
  periodLabel: string;
  statusLabel: string;
  preparedBy: string;
  inChargeName: string;
  approvedBy?: string;
  approvedDate?: string;
  generatedDate: string;
}

export function exportAccountStatementExcel<T>(
  filename: string,
  sheetName: string,
  meta: StatementExcelMeta,
  rows: T[],
  columns: ExcelColumn<T>[],
  totalsRow: (string | number)[],
  signatureLabels: {
    preparedBy: string;
    inChargeName: string;
    inChargeSignature: string;
    approvedBy: string;
  }
): void {
  const sheetRows: SheetRowSpec[] = [
    { values: [meta.hospitalName], styleIndex: 2 },
    { values: [meta.hospitalAddress + (meta.hospitalPhone ? ` | ${meta.hospitalPhone}` : '')], styleIndex: 0 },
    { values: [meta.statementTitle], styleIndex: 1 },
    {
      values: ['Period', meta.periodLabel, 'Status', meta.statusLabel, 'Generated', meta.generatedDate],
      styleIndex: 0,
    },
    {
      values: [
        signatureLabels.preparedBy,
        meta.preparedBy || '-',
        signatureLabels.inChargeName,
        meta.inChargeName || '-',
        signatureLabels.approvedBy,
        meta.approvedBy ? `${meta.approvedBy} (${meta.approvedDate || ''})` : '-',
      ],
      styleIndex: 0,
    },
    { values: [], styleIndex: 0 },
    { values: columns.map((c) => c.header), styleIndex: 1 },
    ...rows.map((row, idx) => ({
      values: columns.map((c) => c.value(row, idx)),
      styleIndex: 0 as const,
    })),
    { values: totalsRow, styleIndex: 1 },
    { values: [], styleIndex: 0 },
    {
      values: [
        `${signatureLabels.preparedBy}: ${meta.preparedBy || '________________'}`,
        '',
        `${signatureLabels.inChargeName}: ${meta.inChargeName || '________________'}`,
        '',
        `${signatureLabels.inChargeSignature}: ________________`,
        '',
      ],
      styleIndex: 0,
    },
  ];

  const bytes = buildXlsxBytes(sheetName || 'Statement', sheetRows);
  triggerXlsxDownload(filename, bytes);
}

export function exportFullJsonBackup(filename: string, payload: Record<string, unknown>): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
