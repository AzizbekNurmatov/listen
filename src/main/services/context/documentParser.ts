import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import mammoth from 'mammoth'
import {
  DOCUMENT_LIMITS,
  type AllowedDocumentExtension,
  type DocumentMetadata,
  type DocumentParseErrorCode,
  type ParsedDocumentResult
} from '@shared/types/context'

export class DocumentParseError extends Error {
  public readonly code: DocumentParseErrorCode

  constructor(code: DocumentParseErrorCode, message: string) {
    super(message)
    this.name = 'DocumentParseError'
    this.code = code
  }
}

const MIME_BY_EXTENSION: Record<AllowedDocumentExtension, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain'
}

const MIN_PDF_MEANINGFUL_CHARS = 20

function resolveExtension(fileName: string): AllowedDocumentExtension {
  const ext = extname(fileName).toLowerCase()
  if (ext === '.pdf' || ext === '.docx' || ext === '.txt') {
    return ext
  }
  throw new DocumentParseError(
    'UNSUPPORTED_TYPE',
    `Unsupported file type "${ext || 'unknown'}". Upload a PDF, DOCX, or TXT file.`
  )
}

function buildSuggestedTitle(fileName: string): string {
  const base = basename(fileName, extname(fileName))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return base.length > 0 ? base.slice(0, 120) : 'Uploaded Document'
}

function normalizeStructuredText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\0/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

function htmlToStructuredText(html: string): string {
  const withStructure = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<h([1-6])[^>]*>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/li>/gi, '')
    .replace(/<\/(p|div|tr|blockquote|section|article)>/gi, '\n\n')
    .replace(/<(td|th)[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '')

  const decoded = decodeHtmlEntities(withStructure)
  const cleanedLines = decoded
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s*\|\s*/, '').replace(/[ \t]+/g, ' ').trimEnd())

  return normalizeStructuredText(cleanedLines.join('\n'))
}

function applyCharLimit(
  text: string,
  warnings: string[]
): { text: string; truncated: boolean } {
  if (text.length <= DOCUMENT_LIMITS.maxExtractedChars) {
    return { text, truncated: false }
  }
  warnings.push(
    `Extracted text exceeded ${DOCUMENT_LIMITS.maxExtractedChars.toLocaleString()} characters and was capped.`
  )
  return {
    text: text.slice(0, DOCUMENT_LIMITS.maxExtractedChars).trimEnd(),
    truncated: true
  }
}

async function parseTxtBuffer(buffer: Buffer): Promise<{ text: string; warnings: string[] }> {
  const text = normalizeStructuredText(buffer.toString('utf8'))
  if (!text) {
    throw new DocumentParseError('EMPTY_FILE', 'This TXT file does not contain any readable text.')
  }
  return { text, warnings: [] }
}

async function parseDocxBuffer(buffer: Buffer): Promise<{ text: string; warnings: string[] }> {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new DocumentParseError(
      'CORRUPTED_FILE',
      'This DOCX file appears invalid or corrupted. Try re-saving it as DOCX or pasting the text manually.'
    )
  }

  const warnings: string[] = []
  try {
    const htmlResult = await mammoth.convertToHtml({ buffer })
    let text = htmlToStructuredText(htmlResult.value)

    if (!text) {
      const rawResult = await mammoth.extractRawText({ buffer })
      text = normalizeStructuredText(rawResult.value)
    }

    if (!text) {
      throw new DocumentParseError(
        'EMPTY_FILE',
        'No readable text was found in this DOCX file.'
      )
    }

    const conversionWarnings = htmlResult.messages
      .filter((msg) => msg.type === 'warning')
      .map((msg) => msg.message)
      .slice(0, 3)
    if (conversionWarnings.length > 0) {
      warnings.push(...conversionWarnings)
    }

    return { text, warnings }
  } catch (error) {
    if (error instanceof DocumentParseError) throw error
    throw new DocumentParseError(
      'CORRUPTED_FILE',
      error instanceof Error
        ? `Unable to parse DOCX file: ${error.message}`
        : 'Unable to parse DOCX file. It may be corrupted or password-protected.'
    )
  }
}

interface PdfTextItemLike {
  str?: string
  hasEOL?: boolean
  transform?: number[]
}

function reconstructPdfPageLines(items: PdfTextItemLike[]): string {
  const lines: string[] = []
  let currentLine = ''
  let lastY: number | null = null
  let prevLineGap = 0

  for (const item of items) {
    const piece = typeof item.str === 'string' ? item.str : ''
    const y = Array.isArray(item.transform) && typeof item.transform[5] === 'number'
      ? item.transform[5]
      : null

    if (y !== null && lastY !== null) {
      const deltaY = Math.abs(lastY - y)
      if (deltaY > 2.5) {
        if (currentLine.trim().length > 0) {
          lines.push(currentLine.trimEnd())
          // Insert a blank line when vertical spacing indicates a paragraph or section break.
          if (prevLineGap > 0 && deltaY > prevLineGap * 1.45 && deltaY > 14) {
            lines.push('')
          } else if (deltaY > 22) {
            lines.push('')
          }
          prevLineGap = deltaY
        }
        currentLine = ''
      }
    }

    if (piece.length > 0) {
      if (currentLine.length > 0 && !currentLine.endsWith(' ') && !piece.startsWith(' ')) {
        currentLine += ' '
      }
      currentLine += piece
    }

    if (item.hasEOL) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine.trimEnd())
      }
      currentLine = ''
    }

    if (y !== null) {
      lastY = y
    }
  }

  if (currentLine.trim().length > 0) {
    lines.push(currentLine.trimEnd())
  }

  // Normalize common PDF bullet glyphs to markdown-style dashes for clean prompt readability.
  const normalizedBullets = lines.map((line) =>
    line.replace(/^(\s*)[•▪◦‣●■]\s*/, '$1- ').replace(/\s{2,}/g, ' ')
  )

  return normalizeStructuredText(normalizedBullets.join('\n'))
}

async function parsePdfBuffer(
  buffer: Buffer
): Promise<{ text: string; pageCount: number; warnings: string[] }> {
  const headerProbe = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('ascii')
  if (!headerProbe.includes('%PDF-')) {
    throw new DocumentParseError(
      'CORRUPTED_FILE',
      'This file does not appear to be a valid PDF document.'
    )
  }

  const warnings: string[] = []
  let pdf: Awaited<ReturnType<(typeof import('unpdf'))['getDocumentProxy']>> | null = null

  try {
    const { getDocumentProxy } = await import('unpdf')
    // Copy into an independent Uint8Array so PDF.js cannot detach the caller's Buffer.
    const data = new Uint8Array(buffer.byteLength)
    data.set(buffer)

    pdf = await getDocumentProxy(data)
    const pageCount = pdf.numPages
    const pageTexts: string[] = []

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      try {
        const content = await page.getTextContent()
        const pageText = reconstructPdfPageLines(content.items as PdfTextItemLike[])
        if (pageText) {
          pageTexts.push(pageText)
        }
      } finally {
        page.cleanup?.()
      }
    }

    const combined = normalizeStructuredText(pageTexts.join('\n\n'))
    const nonWhitespaceLength = combined.replace(/\s+/g, '').length

    if (nonWhitespaceLength < MIN_PDF_MEANINGFUL_CHARS) {
      throw new DocumentParseError(
        'SCANNED_OR_EMPTY_PDF',
        'This PDF contains no extractable text (it may be a scanned image). OCR is not supported yet — please paste the relevant content manually.'
      )
    }

    return { text: combined, pageCount, warnings }
  } catch (error) {
    if (error instanceof DocumentParseError) throw error
    throw new DocumentParseError(
      'CORRUPTED_FILE',
      error instanceof Error
        ? `Unable to parse PDF file: ${error.message}`
        : 'Unable to parse PDF file. It may be corrupted, encrypted, or unsupported.'
    )
  } finally {
    if (pdf) {
      const destroyable = pdf as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> }
      if (typeof destroyable.destroy === 'function') {
        await destroyable.destroy().catch(() => {})
      } else if (typeof destroyable.cleanup === 'function') {
        await destroyable.cleanup().catch(() => {})
      }
    }
  }
}

export async function parseDocumentBuffer(input: {
  fileName: string
  buffer: Buffer | Uint8Array | ArrayBuffer
  mimeType?: string
}): Promise<ParsedDocumentResult> {
  const safeFileName = basename(input.fileName.trim() || 'document')
  const extension = resolveExtension(safeFileName)
  const nodeBuffer = Buffer.isBuffer(input.buffer)
    ? input.buffer
    : input.buffer instanceof Uint8Array
      ? Buffer.from(input.buffer.buffer, input.buffer.byteOffset, input.buffer.byteLength)
      : Buffer.from(input.buffer)

  if (nodeBuffer.byteLength === 0) {
    throw new DocumentParseError('EMPTY_FILE', 'The selected file is empty.')
  }

  if (nodeBuffer.byteLength > DOCUMENT_LIMITS.maxFileSizeBytes) {
    const limitMb = Math.round(DOCUMENT_LIMITS.maxFileSizeBytes / (1024 * 1024))
    throw new DocumentParseError(
      'FILE_TOO_LARGE',
      `File exceeds the ${limitMb} MB size limit. Upload a smaller document or paste the text manually.`
    )
  }

  let extractedText: string
  let warnings: string[]
  let pageCount: number | undefined

  if (extension === '.txt') {
    const parsed = await parseTxtBuffer(nodeBuffer)
    extractedText = parsed.text
    warnings = parsed.warnings
  } else if (extension === '.docx') {
    const parsed = await parseDocxBuffer(nodeBuffer)
    extractedText = parsed.text
    warnings = parsed.warnings
  } else {
    const parsed = await parsePdfBuffer(nodeBuffer)
    extractedText = parsed.text
    warnings = parsed.warnings
    pageCount = parsed.pageCount
  }

  const capped = applyCharLimit(extractedText, warnings)
  const metadata: DocumentMetadata = {
    fileName: safeFileName,
    fileExtension: extension,
    mimeType: input.mimeType?.trim() || MIME_BY_EXTENSION[extension],
    fileSizeBytes: nodeBuffer.byteLength,
    charCount: capped.text.length,
    pageCount,
    warnings: warnings.length > 0 ? warnings : undefined,
    parsedAt: new Date().toISOString()
  }

  return {
    text: capped.text,
    metadata,
    suggestedTitle: buildSuggestedTitle(safeFileName)
  }
}

export async function parseDocumentFile(filePath: string): Promise<ParsedDocumentResult> {
  const fileName = basename(filePath)
  resolveExtension(fileName)

  const stats = statSync(filePath)
  if (!stats.isFile()) {
    throw new DocumentParseError('PARSE_FAILED', 'The selected path is not a readable file.')
  }
  if (stats.size === 0) {
    throw new DocumentParseError('EMPTY_FILE', 'The selected file is empty.')
  }
  if (stats.size > DOCUMENT_LIMITS.maxFileSizeBytes) {
    const limitMb = Math.round(DOCUMENT_LIMITS.maxFileSizeBytes / (1024 * 1024))
    throw new DocumentParseError(
      'FILE_TOO_LARGE',
      `File exceeds the ${limitMb} MB size limit. Upload a smaller document or paste the text manually.`
    )
  }

  const buffer = readFileSync(filePath)
  return parseDocumentBuffer({ fileName, buffer })
}
