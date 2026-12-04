// A small SpreadsheetML writer for the text columns of the weekly report.
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships';
const types = 'http://schemas.openxmlformats.org/package/2006/content-types';
const contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const widths = [30, 26, 16, 16, 52, 28, 16, 18];
const encode = new TextEncoder();
const xmlEscapes = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'};

function escapeXml(text) {
  return String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, character => xmlEscapes[character]);
}

function sheetName(raw, used) {
  const base = raw.replace(/[\x00-\x1f\[\]:*?/\\]/g, ' ').trim().replace(/^'+|'+$/g, '') || 'مقررات';
  let name = base.slice(0, 31).replace(/'+$/g, '').trimEnd();
  for (let i = 2; used.has(name.toLowerCase()); i++) {
    const suffix = ' (' + i + ')';
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return escapeXml(name);
}

function worksheet(rows) {
  const lastCell = String.fromCharCode(64 + widths.length) + rows.length;
  const data = rows.map((row, i) => {
    const cells = row.map((text, column) => {
      const ref = String.fromCharCode(65 + column) + (i + 1);
      const value = escapeXml(String(text).replace(/_x[\dA-F]{4}_/gi, match => '_x005F_' + match.slice(1)));
      return '<c r="' + ref + '" t="inlineStr"' + (i === 0 ? ' s="1"' : '') +
        '><is><t xml:space="preserve">' + value + '</t></is></c>';
    });
    return '<row r="' + (i + 1) + '">' + cells.join('') + '</row>';
  });
  const columns = widths.map((width, i) =>
    '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>');
  return declaration + '<worksheet xmlns="' + spreadsheet + '">' +
    '<dimension ref="A1:' + lastCell + '"/><sheetViews><sheetView rightToLeft="1" workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
    '<cols>' + columns.join('') + '</cols><sheetData>' + data.join('') + '</sheetData>' +
    '<autoFilter ref="A1:' + lastCell + '"/></worksheet>';
}

function styles() {
  const format = font => '<xf numFmtId="0" fontId="' + font + '" fillId="0" borderId="0" xfId="0"/>';
  return declaration + '<styleSheet xmlns="' + spreadsheet + '">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' + format(0) + format(1) + '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

function relationships(entries) {
  return declaration + '<Relationships xmlns="' + packageRel + '">' +
    entries.map(([type, target], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + office + '/' + type +
      '" Target="' + target + '"/>').join('') + '</Relationships>';
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

// ZIP members use store mode. XLSX readers accept the uncompressed package.
function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, content] of files) {
    const name = encode.encode(path);
    const data = encode.encode(content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // January 1, 1980 in DOS date format.
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(local.buffer, name, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    directory.push(central.buffer, name);
    directorySize += central.byteLength + name.length;
    offset += local.byteLength + name.length + data.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

export function createWeeklyXlsx(sheets) {
  const used = new Set();
  const names = sheets.map(sheet => sheetName(sheet.name, used));
  const worksheets = sheets.map((sheet, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', worksheet(sheet.rows)]);
  const workbook = declaration + '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + office + '">' +
    '<bookViews><workbookView/></bookViews><sheets>' + names.map((name, i) =>
      '<sheet name="' + name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>')
    .join('') + '</sheets></workbook>';
  const content = declaration + '<Types xmlns="' + types + '">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="' + contentType + 'sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="' + contentType + 'styles+xml"/>' +
    worksheets.map(([path]) => '<Override PartName="/' + path + '" ContentType="' + contentType +
      'worksheet+xml"/>').join('') + '</Types>';

  return zip([
    ['[Content_Types].xml', content],
    ['_rels/.rels', relationships([['officeDocument', 'xl/workbook.xml']])],
    ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', relationships([
      ...worksheets.map(([path]) => ['worksheet', path.slice(3)]), ['styles', 'styles.xml']
    ])],
    ['xl/styles.xml', styles()],
    ...worksheets
  ]);
}
