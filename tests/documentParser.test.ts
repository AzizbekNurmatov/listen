import { describe, expect, it } from 'vitest'
import { DOCUMENT_LIMITS } from '@shared/types/context'
import { DocumentParseError, parseDocumentBuffer } from '@main/services/context/documentParser'

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1)
      crc = (crc >>> 1) ^ (0xedb88320 & mask)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Creates a minimal standards-compliant uncompressed ZIP archive in memory.
 */
function buildZip(entries: Array<{ name: string; data: string }>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const dataBuf = Buffer.from(entry.data, 'utf8')
    const crc = crc32(dataBuf)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0) // local file header sig
    localHeader.writeUInt16LE(20, 4) // version needed
    localHeader.writeUInt16LE(0, 6) // flags
    localHeader.writeUInt16LE(0, 8) // method: store
    localHeader.writeUInt16LE(0, 10) // mod time
    localHeader.writeUInt16LE(0, 12) // mod date
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(dataBuf.length, 18)
    localHeader.writeUInt32LE(dataBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, dataBuf)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0) // central dir sig
    centralHeader.writeUInt16LE(20, 4) // version made by
    centralHeader.writeUInt16LE(20, 6) // version needed
    centralHeader.writeUInt16LE(0, 8)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt16LE(0, 12)
    centralHeader.writeUInt16LE(0, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(dataBuf.length, 20)
    centralHeader.writeUInt32LE(dataBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + dataBuf.length
  }

  const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0)
  const endRecord = Buffer.alloc(22)
  endRecord.writeUInt32LE(0x06054b50, 0)
  endRecord.writeUInt16LE(0, 4)
  endRecord.writeUInt16LE(0, 6)
  endRecord.writeUInt16LE(entries.length, 8)
  endRecord.writeUInt16LE(entries.length, 10)
  endRecord.writeUInt32LE(centralDirSize, 12)
  endRecord.writeUInt32LE(offset, 16)
  endRecord.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, ...centralParts, endRecord])
}

function buildMinimalDocx(): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Jordan Taylor - Software Engineer</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Experienced building TypeScript desktop and web applications.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>Led migration from legacy REST API to typed GraphQL layer</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>Reduced CI build duration by 40 percent</w:t></w:r>
    </w:p>
    <w:sectPr/>
  </w:body>
</w:document>`

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="0"/>
  </w:num>
</w:numbering>`

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>`

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/numbering.xml', data: numberingXml },
    { name: 'word/_rels/document.xml.rels', data: docRels }
  ])
}

function buildMinimalPdf(lines: string[]): Buffer {
  const escaped = lines.map((line) => line.replace(/[()\\]/g, '\\$&'))
  const streamCommands =
    escaped.length > 0
      ? [
          'BT',
          '/F1 12 Tf',
          '72 720 Td',
          ...escaped.flatMap((line, i) =>
            i === 0 ? [`(${line}) Tj`] : ['0 -16 Td', `(${line}) Tj`]
          ),
          'ET'
        ].join('\n')
      : ''

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamCommands, 'utf8')} >>\nstream\n${streamCommands}\nendstream\nendobj\n`
  ]

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}

describe('documentParser', () => {
  it('parses TXT files while normalizing line endings and preserving paragraphs and bullets', async () => {
    const raw = '\uFEFFExperience\r\n\r\n- Built Electron desktop tools\r\n- Shipped TypeScript APIs\r\n\r\n\r\nEducation\r\nB.S. Computer Science'
    const result = await parseDocumentBuffer({
      fileName: 'my_resume_2026.txt',
      buffer: Buffer.from(raw, 'utf8')
    })

    expect(result.suggestedTitle).toBe('my resume 2026')
    expect(result.metadata.fileExtension).toBe('.txt')
    expect(result.text).toContain('Experience')
    expect(result.text).toContain('- Built Electron desktop tools')
    expect(result.text).toContain('\n\nEducation\nB.S. Computer Science')
    expect(result.text.includes('\r')).toBe(false)
    expect(result.metadata.charCount).toBe(result.text.length)
  })

  it('parses DOCX files preserving headings, paragraphs, and bullet points', async () => {
    const docx = buildMinimalDocx()
    const result = await parseDocumentBuffer({
      fileName: 'resume.docx',
      buffer: docx
    })

    expect(result.metadata.fileExtension).toBe('.docx')
    expect(result.text).toContain('Jordan Taylor - Software Engineer')
    expect(result.text).toContain('Experienced building TypeScript desktop and web applications.')
    expect(result.text).toContain('- Led migration from legacy REST API to typed GraphQL layer')
    expect(result.text).toContain('- Reduced CI build duration by 40 percent')
  })

  it('parses text-based PDF files and reports page count', async () => {
    const pdf = buildMinimalPdf([
      'Jordan Taylor',
      'Senior Software Engineer',
      '- Designed low-latency streaming pipelines in Node.js and TypeScript',
      '- Mentored four engineers across backend and desktop teams'
    ])
    const result = await parseDocumentBuffer({
      fileName: 'candidate-resume.pdf',
      buffer: pdf
    })

    expect(result.metadata.fileExtension).toBe('.pdf')
    expect(result.metadata.pageCount).toBe(1)
    expect(result.text).toContain('Jordan Taylor')
    expect(result.text).toContain('Senior Software Engineer')
    expect(result.text).toContain('low-latency streaming pipelines')
  })

  it('reports SCANNED_OR_EMPTY_PDF for PDFs with no extractable text', async () => {
    const emptyPdf = buildMinimalPdf([])

    await expect(
      parseDocumentBuffer({ fileName: 'scanned-resume.pdf', buffer: emptyPdf })
    ).rejects.toMatchObject({
      name: 'DocumentParseError',
      code: 'SCANNED_OR_EMPTY_PDF'
    })
  })

  it('rejects corrupted PDF and DOCX files with clear errors', async () => {
    await expect(
      parseDocumentBuffer({ fileName: 'broken.pdf', buffer: Buffer.from('not a pdf', 'utf8') })
    ).rejects.toBeInstanceOf(DocumentParseError)

    await expect(
      parseDocumentBuffer({ fileName: 'broken.docx', buffer: Buffer.from('not a zip', 'utf8') })
    ).rejects.toMatchObject({ code: 'CORRUPTED_FILE' })
  })

  it('validates unsupported types, empty files, and max file size', async () => {
    await expect(
      parseDocumentBuffer({ fileName: 'notes.md', buffer: Buffer.from('hello', 'utf8') })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_TYPE' })

    await expect(
      parseDocumentBuffer({ fileName: 'empty.txt', buffer: Buffer.alloc(0) })
    ).rejects.toMatchObject({ code: 'EMPTY_FILE' })

    const oversized = Buffer.alloc(DOCUMENT_LIMITS.maxFileSizeBytes + 1, 0x61)
    await expect(
      parseDocumentBuffer({ fileName: 'huge.txt', buffer: oversized })
    ).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' })
  })
})
