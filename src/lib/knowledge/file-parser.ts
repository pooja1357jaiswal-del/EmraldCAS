import { inflateRawSync, inflateSync } from "node:zlib";
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  ALLOWED_UPLOAD_MIME_TYPES,
  DEFAULT_MAX_FILE_SIZE_BYTES,
} from "./constants";

export type SupportedExtension = (typeof ALLOWED_UPLOAD_EXTENSIONS)[number];

export interface ExtractedDocumentResult {
  extension: SupportedExtension;
  cleanedText: string;
  characterCount: number;
  wordCount: number;
  pageOrSectionCount: number;
  warnings: string[];
}

export interface TextChunk {
  chunkIndex: number;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
  metadata: {
    chunkIndex: number;
    charStart: number;
    charEnd: number;
    tokenEstimate: number;
  };
}

export function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return "";
  return fileName.slice(dot).toLowerCase();
}

export function validateUploadFile(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  maxBytes?: number;
}): { ok: true; extension: SupportedExtension } | { ok: false; error: string } {
  const maxBytes = params.maxBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  if (!params.fileName.trim()) {
    return { ok: false, error: "File name is required." };
  }
  if (params.buffer.length === 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }
  if (params.buffer.length > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return { ok: false, error: `File exceeds the ${mb} MB size limit.` };
  }

  const ext = getFileExtension(params.fileName);
  if (
    !ALLOWED_UPLOAD_EXTENSIONS.includes(ext as SupportedExtension)
  ) {
    return {
      ok: false,
      error: `Unsupported file type (${ext || "unknown"}). Allowed formats: PDF, DOCX, TXT, MD, CSV.`,
    };
  }

  if (
    params.mimeType &&
    params.mimeType !== "application/octet-stream" &&
    !ALLOWED_UPLOAD_MIME_TYPES.has(params.mimeType.toLowerCase())
  ) {
    return {
      ok: false,
      error: `Unsupported MIME type: ${params.mimeType}.`,
    };
  }

  // Magic-byte signature verification & executable rejection
  const head4 = params.buffer.subarray(0, 4);
  if (
    (head4[0] === 0x4d && head4[1] === 0x5a) || // PE/MZ executable
    (head4[0] === 0x7f && head4[1] === 0x45 && head4[2] === 0x4c && head4[3] === 0x46) || // ELF
    (head4[0] === 0xca && head4[1] === 0xfe && head4[2] === 0xba && head4[3] === 0xbe) // Mach-O
  ) {
    return {
      ok: false,
      error: "Executable binary signatures are blocked by security validation.",
    };
  }

  if (ext === ".pdf") {
    const pdfPrefix = params.buffer.subarray(0, 1024).toString("latin1");
    if (!pdfPrefix.includes("%PDF-")) {
      return {
        ok: false,
        error: "File extension is .pdf, but the file header is not a valid PDF.",
      };
    }
  } else if (ext === ".docx") {
    const isZip =
      params.buffer.length >= 4 &&
      params.buffer[0] === 0x50 &&
      params.buffer[1] === 0x4b &&
      (params.buffer[2] === 0x03 || params.buffer[2] === 0x05);
    if (!isZip) {
      return {
        ok: false,
        error: "File extension is .docx, but the file is not a valid OOXML ZIP archive.",
      };
    }
  } else {
    // Text formats must not contain NUL bytes (except UTF-16 BOM text)
    const hasUtf16Bom =
      (params.buffer[0] === 0xff && params.buffer[1] === 0xfe) ||
      (params.buffer[0] === 0xfe && params.buffer[1] === 0xff);
    if (!hasUtf16Bom && params.buffer.includes(0x00)) {
      return {
        ok: false,
        error: "Text file contains unexpected binary null bytes.",
      };
    }
  }

  return { ok: true, extension: ext as SupportedExtension };
}

export async function runMalwareScanIfConfigured(params: {
  fileName: string;
  mimeType: string;
  sha256: string;
  sizeBytes: number;
}): Promise<{ ok: true; scanned: boolean } | { ok: false; error: string }> {
  const webhookUrl = process.env.MALWARE_SCAN_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return { ok: true, scanned: false };
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        ok: false,
        error: `Malware scanner service returned HTTP ${response.status}.`,
      };
    }
    const verdict = (await response.json().catch(() => null)) as {
      clean?: boolean;
      reason?: string;
    } | null;
    if (!verdict || verdict.clean !== true) {
      return {
        ok: false,
        error: verdict?.reason ?? "File did not pass malware scanning.",
      };
    }
    return { ok: true, scanned: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Malware scan failed: ${error.message}`
          : "Malware scan failed.",
    };
  }
}

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkText(
  text: string,
  options: { chunkSize?: number; chunkOverlap?: number } = {},
): TextChunk[] {
  const cleaned = cleanExtractedText(text);
  if (!cleaned) return [];

  const chunkSize = Math.max(200, Math.min(options.chunkSize ?? 1000, 4000));
  const chunkOverlap = Math.max(
    0,
    Math.min(options.chunkOverlap ?? 200, chunkSize - 50),
  );

  const chunks: TextChunk[] = [];
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < cleaned.length) {
    let end = Math.min(cursor + chunkSize, cleaned.length);
    if (end < cleaned.length) {
      // Prefer breaking on paragraph or sentence boundary near the end of the window
      const windowSlice = cleaned.slice(cursor, end);
      const minBreak = Math.floor(chunkSize * 0.55);
      const paraBreak = windowSlice.lastIndexOf("\n\n");
      const lineBreak = windowSlice.lastIndexOf("\n");
      const sentenceBreak = Math.max(
        windowSlice.lastIndexOf(". "),
        windowSlice.lastIndexOf("? "),
        windowSlice.lastIndexOf("! "),
      );
      const spaceBreak = windowSlice.lastIndexOf(" ");

      if (paraBreak >= minBreak) {
        end = cursor + paraBreak + 2;
      } else if (lineBreak >= minBreak) {
        end = cursor + lineBreak + 1;
      } else if (sentenceBreak >= minBreak) {
        end = cursor + sentenceBreak + 2;
      } else if (spaceBreak >= minBreak) {
        end = cursor + spaceBreak + 1;
      }
    }

    const slice = cleaned.slice(cursor, end).trim();
    if (slice.length > 0) {
      const tokenEstimate = estimateTokens(slice);
      chunks.push({
        chunkIndex,
        content: slice,
        charStart: cursor,
        charEnd: end,
        tokenEstimate,
        metadata: {
          chunkIndex,
          charStart: cursor,
          charEnd: end,
          tokenEstimate,
        },
      });
      chunkIndex += 1;
    }

    if (end >= cleaned.length) break;
    const nextCursor = Math.max(cursor + 1, end - chunkOverlap);
    cursor = nextCursor;
  }

  return chunks;
}

function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.alloc(buffer.length - 2);
    for (let i = 2; i + 1 < buffer.length; i += 2) {
      swapped[i - 2] = buffer[i + 1];
      swapped[i - 1] = buffer[i];
    }
    return swapped.toString("utf16le");
  }
  return buffer.toString("utf8");
}

function parseCsvToStructuredText(csvRaw: string): {
  text: string;
  rowCount: number;
} {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvRaw.length; i += 1) {
    const char = csvRaw[i];
    const next = csvRaw[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field.trim());
      field = "";
    } else if (char === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (char === "\n" || char === "\r") {
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);

  if (rows.length === 0) return { text: "", rowCount: 0 };
  const headers = rows[0];
  if (rows.length === 1) {
    return { text: headers.join(" | "), rowCount: 1 };
  }

  const lines = rows.slice(1).map((cells, idx) => {
    const pairs = headers
      .map((header, colIdx) => {
        const val = cells[colIdx] ?? "";
        return val ? `${header || `Column ${colIdx + 1}`}: ${val}` : "";
      })
      .filter(Boolean);
    return `Row ${idx + 1} — ${pairs.join(" | ")}`;
  });

  return { text: lines.join("\n"), rowCount: rows.length - 1 };
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    );
}

function extractZipEntry(buffer: Buffer, targetFileName: string): Buffer | null {
  // Locate End of Central Directory (PK\x05\x06)
  let eocdOffset = -1;
  const searchStart = Math.max(0, buffer.length - 65_557);
  for (let i = buffer.length - 22; i >= searchStart; i -= 1) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    let offset = cdOffset;

    for (let entry = 0; entry < totalEntries && offset + 46 <= buffer.length; entry += 1) {
      if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
      const compressionMethod = buffer.readUInt16LE(offset + 10);
      const compressedSize = buffer.readUInt32LE(offset + 20);
      const fileNameLength = buffer.readUInt16LE(offset + 28);
      const extraLength = buffer.readUInt16LE(offset + 30);
      const commentLength = buffer.readUInt16LE(offset + 32);
      const localHeaderOffset = buffer.readUInt32LE(offset + 42);
      const entryName = buffer
        .subarray(offset + 46, offset + 46 + fileNameLength)
        .toString("utf8");

      if (entryName === targetFileName) {
        if (localHeaderOffset + 30 > buffer.length) return null;
        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compressedData = buffer.subarray(
          dataStart,
          dataStart + compressedSize,
        );

        if (compressionMethod === 0) return compressedData;
        if (compressionMethod === 8) return inflateRawSync(compressedData);
        return null;
      }

      offset += 46 + fileNameLength + extraLength + commentLength;
    }
  }

  return null;
}

function extractDocxText(buffer: Buffer): { text: string; paragraphs: number } {
  const xmlBuffer = extractZipEntry(buffer, "word/document.xml");
  if (!xmlBuffer) {
    throw new Error(
      "Could not locate word/document.xml inside the uploaded DOCX file.",
    );
  }
  const xml = xmlBuffer.toString("utf8");
  const paragraphMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  const paragraphs: string[] = [];

  for (const para of paragraphMatches) {
    const normalized = para
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n");
    const runs = Array.from(
      normalized.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g),
      (m) => decodeXmlEntities(m[1]),
    );
    const line = runs.join("").trim();
    if (line) paragraphs.push(line);
  }

  return {
    text: paragraphs.join("\n\n"),
    paragraphs: paragraphs.length,
  };
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === "n") out += "\n";
    else if (esc === "r") out += "\r";
    else if (esc === "t") out += "\t";
    else if (esc === "b") out += "\b";
    else if (esc === "f") out += "\f";
    else if (esc === "(" || esc === ")" || esc === "\\") out += esc;
    else if (esc === "\r" && raw[i + 1] === "\n") i += 1;
    else if (esc === "\n" || esc === "\r") continue;
    else if (esc >= "0" && esc <= "7") {
      const oct = raw.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0] ?? esc;
      i += oct.length - 1;
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }
  return out;
}

function decodePdfHexString(
  hexRaw: string,
  cmap: Map<string, string>,
): string {
  const hex = hexRaw.replace(/[^0-9a-fA-F]/g, "");
  if (hex.length === 0) return "";

  // Check UTF-16BE BOM
  if (hex.toUpperCase().startsWith("FEFF") && hex.length >= 8) {
    let text = "";
    for (let i = 4; i + 3 < hex.length; i += 4) {
      text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    }
    return text;
  }

  // Try ToUnicode CMap lookup (4-hex-digit glyphs then 2-hex-digit glyphs)
  if (cmap.size > 0) {
    if (hex.length % 4 === 0) {
      let mapped = "";
      let matched = 0;
      for (let i = 0; i < hex.length; i += 4) {
        const key = hex.slice(i, i + 4).toUpperCase();
        const val = cmap.get(key);
        if (val !== undefined) {
          mapped += val;
          matched += 1;
        }
      }
      if (matched > 0 && matched * 4 === hex.length) return mapped;
    }
    if (hex.length % 2 === 0) {
      let mapped = "";
      let matched = 0;
      for (let i = 0; i < hex.length; i += 2) {
        const key = hex.slice(i, i + 2).toUpperCase();
        const val = cmap.get(key);
        if (val !== undefined) {
          mapped += val;
          matched += 1;
        }
      }
      if (matched > 0 && matched * 2 === hex.length) return mapped;
    }
  }

  let out = "";
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (code >= 32 || code === 9 || code === 10 || code === 13) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parsePdfToUnicodeCMap(content: string, cmap: Map<string, string>) {
  const bfcharBlocks = content.match(/beginbfchar[\s\S]*?endbfchar/g) ?? [];
  for (const block of bfcharBlocks) {
    const pairs = block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const pair of pairs) {
      const src = pair[1].toUpperCase();
      const dstHex = pair[2];
      let decoded = "";
      for (let i = 0; i + 3 < dstHex.length; i += 4) {
        decoded += String.fromCharCode(parseInt(dstHex.slice(i, i + 4), 16));
      }
      if (decoded) cmap.set(src, decoded);
    }
  }
}

function extractTextFromPdfContentStream(
  streamText: string,
  cmap: Map<string, string>,
): string[] {
  const segments: string[] = [];
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) ?? [];

  for (const block of btBlocks) {
    const lines: string[] = [];
    let i = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === "(") {
        // Parse balanced PDF literal string
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === "\\") {
            j += 2;
            continue;
          }
          if (block[j] === "(") depth += 1;
          else if (block[j] === ")") depth -= 1;
          j += 1;
        }
        const literal = decodePdfLiteralString(block.slice(i + 1, j - 1));
        const after = block.slice(j, j + 16);
        if (/^\s*(?:Tj|'|")/.test(after)) {
          lines.push(literal);
        }
        i = j;
        continue;
      }

      if (ch === "[") {
        // Parse TJ array
        let j = i + 1;
        const pieces: string[] = [];
        while (j < block.length && block[j] !== "]") {
          if (block[j] === "(") {
            let depth = 1;
            let k = j + 1;
            while (k < block.length && depth > 0) {
              if (block[k] === "\\") {
                k += 2;
                continue;
              }
              if (block[k] === "(") depth += 1;
              else if (block[k] === ")") depth -= 1;
              k += 1;
            }
            pieces.push(decodePdfLiteralString(block.slice(j + 1, k - 1)));
            j = k;
            continue;
          }
          if (block[j] === "<" && block[j + 1] !== "<") {
            const endHex = block.indexOf(">", j + 1);
            if (endHex > j) {
              pieces.push(decodePdfHexString(block.slice(j + 1, endHex), cmap));
              j = endHex + 1;
              continue;
            }
          }
          const numMatch = block.slice(j).match(/^-?\d+(?:\.\d+)?/);
          if (numMatch) {
            const kern = Number(numMatch[0]);
            if (kern <= -120) pieces.push(" ");
            j += numMatch[0].length;
            continue;
          }
          j += 1;
        }
        const after = block.slice(j + 1, j + 16);
        if (/^\s*TJ/.test(after) && pieces.length > 0) {
          lines.push(pieces.join(""));
        }
        i = j + 1;
        continue;
      }

      if (ch === "<" && block[i + 1] !== "<") {
        const endHex = block.indexOf(">", i + 1);
        if (endHex > i) {
          const decoded = decodePdfHexString(block.slice(i + 1, endHex), cmap);
          const after = block.slice(endHex + 1, endHex + 16);
          if (/^\s*(?:Tj|'|")/.test(after) && decoded) {
            lines.push(decoded);
          }
          i = endHex + 1;
          continue;
        }
      }

      i += 1;
    }

    const joined = lines.join(" ").replace(/\s+/g, " ").trim();
    if (joined) segments.push(joined);
  }

  return segments;
}

function extractPdfText(buffer: Buffer): {
  text: string;
  pageHints: number;
  warnings: string[];
} {
  const rawLatin1 = buffer.toString("latin1");
  if (/\/Encrypt\b/.test(rawLatin1)) {
    throw new Error(
      "Encrypted or password-protected PDFs are not supported. Remove protection and re-upload.",
    );
  }

  const decompressedStreams: string[] = [];
  const cmap = new Map<string, string>();
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\n?endstream/g;

  for (const match of rawLatin1.matchAll(streamRegex)) {
    const dict = match[1];
    const bodyLatin1 = match[2];
    const bodyBuffer = Buffer.from(bodyLatin1, "latin1");
    let decoded = bodyLatin1;

    if (/\/FlateDecode\b/.test(dict)) {
      try {
        decoded = inflateSync(bodyBuffer).toString("latin1");
      } catch {
        try {
          decoded = inflateRawSync(bodyBuffer).toString("latin1");
        } catch {
          continue;
        }
      }
    }

    if (decoded.includes("beginbfchar")) {
      parsePdfToUnicodeCMap(decoded, cmap);
    }
    if (decoded.includes("BT") && decoded.includes("ET")) {
      decompressedStreams.push(decoded);
    }
  }

  // Also inspect uncompressed BT...ET outside matched dictionary streams
  if (decompressedStreams.length === 0 && rawLatin1.includes("BT")) {
    decompressedStreams.push(rawLatin1);
  }

  const segments = decompressedStreams.flatMap((stream) =>
    extractTextFromPdfContentStream(stream, cmap),
  );

  const pageMatches = rawLatin1.match(/\/Type\s*\/Page\b/g);
  const pageHints = Math.max(1, pageMatches?.length ?? 1);
  const text = segments.join("\n\n").trim();

  if (!text) {
    throw new Error(
      "No extractable text was found in this PDF. Scanned/image-only PDFs or unsupported font encodings require OCR or TXT/DOCX export first.",
    );
  }

  const warnings: string[] = [];
  if (text.length < 30) {
    warnings.push("Very little readable text was extracted from this PDF.");
  }

  return { text, pageHints, warnings };
}

export function extractDocumentText(params: {
  fileName: string;
  extension: SupportedExtension;
  buffer: Buffer;
}): ExtractedDocumentResult {
  const warnings: string[] = [];
  let rawText = "";
  let pageOrSectionCount = 1;

  if (params.extension === ".txt" || params.extension === ".md") {
    rawText = decodeTextBuffer(params.buffer);
    pageOrSectionCount = Math.max(
      1,
      rawText.split(/\n#{1,3}\s+/).length,
    );
  } else if (params.extension === ".csv") {
    const csvText = decodeTextBuffer(params.buffer);
    const parsed = parseCsvToStructuredText(csvText);
    rawText = parsed.text;
    pageOrSectionCount = Math.max(1, parsed.rowCount);
  } else if (params.extension === ".docx") {
    const parsed = extractDocxText(params.buffer);
    rawText = parsed.text;
    pageOrSectionCount = Math.max(1, parsed.paragraphs);
  } else if (params.extension === ".pdf") {
    const parsed = extractPdfText(params.buffer);
    rawText = parsed.text;
    pageOrSectionCount = parsed.pageHints;
    warnings.push(...parsed.warnings);
  }

  const cleanedText = cleanExtractedText(rawText);
  if (!cleanedText) {
    throw new Error(
      `No readable text content could be extracted from ${params.fileName}.`,
    );
  }

  const wordCount = cleanedText.split(/\s+/).filter(Boolean).length;
  return {
    extension: params.extension,
    cleanedText,
    characterCount: cleanedText.length,
    wordCount,
    pageOrSectionCount,
    warnings,
  };
}
