import { useState, type DragEvent } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload
} from 'lucide-react'
import {
  DOCUMENT_LIMITS,
  type DocumentMetadata,
  type DocumentParseErrorCode,
  type ParsedDocumentResult
} from '@shared/types/context'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface DocumentDropzoneProps {
  label?: string
  description?: string
  existingDocument?: {
    title: string
    content: string
    documentMeta: DocumentMetadata | null
  } | null
  onParsed: (result: ParsedDocumentResult) => Promise<void> | void
  onRemove?: () => Promise<void> | void
  onPasteFallback?: () => void
  compact?: boolean
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function DocumentDropzone({
  label = 'Upload document',
  description = 'PDF, DOCX, or TXT · Max 10 MB',
  existingDocument,
  onParsed,
  onRemove,
  onPasteFallback,
  compact = false
}: DocumentDropzoneProps) {
  const [dragging, setDragging] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [error, setError] = useState<{ message: string; code: DocumentParseErrorCode } | null>(null)

  const handleNativePick = async () => {
    setError(null)
    setParsing(true)
    try {
      const response = await window.cue.context.pickAndParseDocument()
      if (response.cancelled) return
      if (!response.ok) {
        setError({ message: response.error, code: response.errorCode })
        return
      }
      await onParsed(response.result)
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Unable to parse selected file.',
        code: 'PARSE_FAILED'
      })
    } finally {
      setParsing(false)
    }
  }

  const handleDroppedFile = async (file: File) => {
    setError(null)
    const lowerName = file.name.toLowerCase()
    const validExt = DOCUMENT_LIMITS.allowedExtensions.some((ext) => lowerName.endsWith(ext))
    if (!validExt) {
      setError({
        message: 'Unsupported file type. Please drop a PDF, DOCX, or TXT file.',
        code: 'UNSUPPORTED_TYPE'
      })
      return
    }
    if (file.size === 0) {
      setError({ message: 'The dropped file is empty.', code: 'EMPTY_FILE' })
      return
    }
    if (file.size > DOCUMENT_LIMITS.maxFileSizeBytes) {
      setError({
        message: 'File exceeds the 10 MB size limit. Upload a smaller file or paste the text.',
        code: 'FILE_TOO_LARGE'
      })
      return
    }

    setParsing(true)
    try {
      const arrayBuffer = await file.arrayBuffer()
      const response = await window.cue.context.parseDocumentBuffer({
        fileName: file.name,
        mimeType: file.type || undefined,
        data: arrayBuffer
      })
      if (!response.ok) {
        setError({ message: response.error, code: response.errorCode })
        return
      }
      await onParsed(response.result)
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Unable to parse dropped file.',
        code: 'PARSE_FAILED'
      })
    } finally {
      setParsing(false)
    }
  }

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (!dragging) setDragging(true)
  }

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void handleDroppedFile(file)
    }
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          'rounded-xl border border-dashed transition-all',
          dragging
            ? 'border-accent bg-accent-muted/35'
            : 'border-border-strong/80 bg-surface-elevated/50 hover:border-border-strong',
          compact ? 'px-3.5 py-2.5' : 'px-4 py-4'
        )}
      >
        {parsing ? (
          <div className="flex items-center justify-center gap-2 py-1 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
            <span>Extracting document text…</span>
          </div>
        ) : existingDocument ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-accent" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">
                    {existingDocument.documentMeta?.fileName ?? existingDocument.title}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    {existingDocument.documentMeta && (
                      <>
                        <Badge variant="neutral" className="uppercase">
                          {existingDocument.documentMeta.fileExtension.replace('.', '')}
                        </Badge>
                        <span>{formatFileSize(existingDocument.documentMeta.fileSizeBytes)}</span>
                        {existingDocument.documentMeta.pageCount && (
                          <span>
                            {existingDocument.documentMeta.pageCount}{' '}
                            {existingDocument.documentMeta.pageCount === 1 ? 'page' : 'pages'}
                          </span>
                        )}
                      </>
                    )}
                    <span>{existingDocument.content.length.toLocaleString()} chars</span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPreviewOpen((prev) => !prev)}
                  title={previewOpen ? 'Hide extracted preview' : 'Preview extracted text'}
                >
                  {previewOpen ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                  Preview
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleNativePick()}
                >
                  <RefreshCw className="h-3 w-3" />
                  Replace
                </Button>
                {onRemove && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => void onRemove()}
                    title="Remove document"
                    className="text-muted-foreground hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {existingDocument.documentMeta?.warnings &&
              existingDocument.documentMeta.warnings.length > 0 && (
                <div className="rounded-lg border border-warning/25 bg-warning/8 px-2.5 py-1.5 text-[10px] text-warning">
                  {existingDocument.documentMeta.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}

            {previewOpen && (
              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background/80 p-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
                {existingDocument.content}
              </pre>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground shadow-[var(--shadow-control)]">
                <Upload className="h-3.5 w-3.5" />
              </div>
              <div>
                <p className="text-xs font-medium text-foreground">{label}</p>
                <p className="text-[11px] text-muted-foreground">
                  Drag and drop here, or browse · {description}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleNativePick()}
            >
              Browse File
            </Button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-muted px-3 py-2 text-[11px] text-danger">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="space-y-1">
            <p>{error.message}</p>
            {error.code === 'SCANNED_OR_EMPTY_PDF' && onPasteFallback && (
              <button
                type="button"
                onClick={onPasteFallback}
                className="underline hover:opacity-80 cursor-pointer"
              >
                Paste resume or document text manually instead
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
