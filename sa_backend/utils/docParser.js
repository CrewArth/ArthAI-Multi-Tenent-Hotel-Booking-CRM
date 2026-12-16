import { createRequire } from 'module';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import path from 'path';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');

const SUPPORTED_EXTENSIONS = new Set(['pdf', 'docx', 'xlsx', 'xls', 'csv', 'txt', 'md']);

export const getFileExtension = (fileName = '') => {
  return path.extname(fileName).replace('.', '').toLowerCase();
};

export const isSupportedDocument = (fileName = '') => {
  return SUPPORTED_EXTENSIONS.has(getFileExtension(fileName));
};

/**
 * Extracts readable text segments from PDF, Word (.docx), Excel (.xlsx/.xls/.csv), or plain text/markdown.
 * Returns array of { text, metadata: { page, sheet } }.
 */
export const extractDocumentSegments = async (buffer, fileName) => {
  const ext = getFileExtension(fileName);

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type ".${ext}". Allowed: pdf, docx, xlsx, xls, csv, txt, md`);
  }

  if (ext === 'pdf') {
    const parsed = await pdfParse(buffer);
    const cleanText = String(parsed?.text || '').replace(/\r\n/g, '\n').trim();
    if (cleanText.length < 20) {
      throw new Error('Scanned or image-only PDF detected. Please upload a text-based PDF or Word document.');
    }
    return [{ text: cleanText, metadata: { page: null, sheet: null } }];
  }

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const cleanText = String(result?.value || '').replace(/\r\n/g, '\n').trim();
    if (!cleanText) {
      throw new Error('The Word document appears to be empty.');
    }
    return [{ text: cleanText, metadata: { page: null, sheet: null } }];
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const segments = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (!rows.length) continue;

      const lines = rows.map((row, idx) => {
        const pairs = Object.entries(row)
          .filter(([, val]) => val !== '' && val !== null && val !== undefined)
          .map(([key, val]) => `${key}: ${val}`);
        return `Row ${idx + 1}: ${pairs.join(' | ')}`;
      }).filter(Boolean);

      if (lines.length) {
        segments.push({
          text: `Sheet: ${sheetName}\n${lines.join('\n')}`,
          metadata: { page: null, sheet: sheetName },
        });
      }
    }

    if (!segments.length) {
      throw new Error('The spreadsheet contains no readable rows.');
    }
    return segments;
  }

  // txt or md
  const plainText = buffer.toString('utf-8').replace(/\r\n/g, '\n').trim();
  if (!plainText) {
    throw new Error('The text document appears to be empty.');
  }
  return [{ text: plainText, metadata: { page: null, sheet: null } }];
};
