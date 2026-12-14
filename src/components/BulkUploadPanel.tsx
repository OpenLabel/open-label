/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { CategoryTemplate } from '@/templates/base';
import type { PassportFormData, ProductCategory } from '@/types/passport';
import {
  BATTERY_BULK_PER_ROW_FIELDS,
  batteryBulkBaseCheck,
  buildCsvTemplate,
  buildPassports,
  parseCsv,
  partitionByExistingKeys,
  validateBulkRows,
  type BulkIssue,
  type BulkValidationResult,
} from '@/lib/bulkPassports';
import { buildLinksCsv, type LinkRow } from '@/lib/bulkOutputs';
import { planQrZipParts, type QrZipPart } from '@/lib/bulkQr';
import { toLinkRows, type BulkCreateAdapter } from '@/lib/bulkCreate';

/** How many problems the table shows. The full list is always available as a download. */
export const ERROR_TABLE_LIMIT = 100;

export interface BulkUploadPanelProps {
  template: CategoryTemplate;
  /** Model-level answers shared by every passport. */
  base: Record<string, unknown>;
  category: ProductCategory;
  language: string;
  /** Passports are named "<baseName> <serial number>". */
  baseName: string;
  /** Field that identifies one product. */
  keyField?: string;
  /** Columns the user fills in for every row. */
  perRowFields?: readonly string[];
  adapter: BulkCreateAdapter;
  /** Site address the QR codes point to, for example https://open-label.eu */
  publicBaseUrl: string;
  imageUrl?: string | null;
  description?: string;
}

type Phase = 'idle' | 'checking' | 'ready' | 'creating' | 'done' | 'failed';

/** FileReader instead of File.text(), which older browsers and test environments lack. */
function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file, 'utf-8');
  });
}

function saveFile(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function allIssues(result: BulkValidationResult): BulkIssue[] {
  return [...result.fileIssues, ...result.rows.flatMap((row) => row.issues)];
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function BulkUploadPanel({
  template,
  base,
  category,
  language,
  baseName,
  keyField = 'battery_unique_identifier',
  perRowFields = BATTERY_BULK_PER_ROW_FIELDS,
  adapter,
  publicBaseUrl,
  imageUrl,
  description,
}: BulkUploadPanelProps) {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [fileName, setFileName] = useState('');
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');
  const [validation, setValidation] = useState<BulkValidationResult | null>(null);
  const [existingKeys, setExistingKeys] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'stop' | 'skip'>('stop');
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [failure, setFailure] = useState('');
  const [zipProgress, setZipProgress] = useState<Record<string, number>>({});

  const issues = useMemo(() => (validation ? allIssues(validation) : []), [validation]);
  const partition = useMemo(
    () => (validation?.ok ? partitionByExistingKeys(validation, existingKeys, keyField, mode) : null),
    [validation, existingKeys, keyField, mode],
  );
  const zipParts: QrZipPart[] = useMemo(() => planQrZipParts(links, 'battery-qr-codes'), [links]);

  const issueText = (issue: BulkIssue) => t(`bulk.issue.${issue.code}`, { column: issue.column ?? '' });

  async function handleFile(file: File) {
    setFileName(file.name);
    setValidation(null);
    setFailure('');
    setPhase('checking');
    try {
      const csv = parseCsv(await readFileText(file));
      setDelimiter(csv.delimiter);
      const result = validateBulkRows({ template, base, csv, keyField, baseCheck: batteryBulkBaseCheck });
      setValidation(result);
      if (!result.ok) {
        setPhase('idle');
        return;
      }
      setExistingKeys(await adapter.fetchExistingKeys(keyField));
      setPhase('ready');
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      setPhase('failed');
    }
  }

  async function handleCreate() {
    if (!validation?.ok || !partition || partition.blocked || partition.toCreate.length === 0) return;
    setPhase('creating');
    setFailure('');
    try {
      const passports: PassportFormData[] = buildPassports(
        { ...validation, rows: partition.toCreate },
        { category, language, keyField, baseName, imageUrl, description },
      );
      const created = await adapter.createAll({ passports, base, keyField });
      setLinks(toLinkRows(created, publicBaseUrl));
      setSkipped(partition.conflicts.length);
      setPhase('done');
    } catch (error) {
      // All-or-nothing: nothing was created, so the user can fix the problem and try again.
      setFailure(error instanceof Error ? error.message : String(error));
      setPhase('failed');
    }
  }

  function reset() {
    setPhase('idle');
    setValidation(null);
    setFileName('');
    setFailure('');
    if (fileInput.current) fileInput.current.value = '';
  }

  function downloadTemplate(chosen: ',' | ';') {
    saveFile(
      `battery-passports-template.csv`,
      buildCsvTemplate(template, { perRowFields: [...perRowFields], includeInternal: false, delimiter: chosen }),
      'text/csv;charset=utf-8',
    );
  }

  function downloadErrors() {
    const lines = [['row', 'column', 'problem'], ...issues.map((i) => [String(i.row || ''), i.column ?? '', issueText(i)])];
    saveFile('upload-problems.csv', `${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`, 'text/csv;charset=utf-8');
  }

  async function downloadZip(part: QrZipPart) {
    setZipProgress((p) => ({ ...p, [part.name]: 0 }));
    const data = await part.build((done, total) => setZipProgress((p) => ({ ...p, [part.name]: Math.round((done / total) * 100) })));
    saveFile(part.name, new Uint8Array(data), 'application/zip');
    setZipProgress((p) => {
      const next = { ...p };
      delete next[part.name];
      return next;
    });
  }

  return (
    <div className="space-y-6" data-testid="bulk-upload-panel">
      {phase !== 'done' && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">{t('bulk.step1.title')}</h3>
          <p className="text-sm text-muted-foreground">{t('bulk.step1.body', { max: 10000 })}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => downloadTemplate(',')}>
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {t('bulk.template.comma')}
            </Button>
            <Button type="button" variant="outline" onClick={() => downloadTemplate(';')}>
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {t('bulk.template.semicolon')}
            </Button>
          </div>
          <div>
            <input
              ref={fileInput}
              id="bulk-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              data-testid="bulk-file-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <Button type="button" onClick={() => fileInput.current?.click()} disabled={phase === 'checking' || phase === 'creating'}>
              {phase === 'checking' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {t('bulk.chooseFile')}
            </Button>
            {fileName && <span className="ml-3 text-sm text-muted-foreground">{fileName}</span>}
          </div>
        </section>
      )}

      {validation && !validation.ok && (
        <section className="space-y-3" data-testid="bulk-errors">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{t('bulk.errors.title', { count: issues.length })}</AlertTitle>
            <AlertDescription>{t('bulk.errors.body')}</AlertDescription>
          </Alert>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('bulk.errors.row')}</TableHead>
                <TableHead>{t('bulk.errors.column')}</TableHead>
                <TableHead>{t('bulk.errors.problem')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {issues.slice(0, ERROR_TABLE_LIMIT).map((issue, index) => (
                <TableRow key={`${issue.row}-${issue.column ?? ''}-${issue.code}-${index}`}>
                  <TableCell>{issue.row || t('bulk.errors.wholeFile')}</TableCell>
                  <TableCell className="font-mono text-xs">{issue.column ?? ''}</TableCell>
                  <TableCell>{issueText(issue)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {issues.length > ERROR_TABLE_LIMIT && (
            <p className="text-sm text-muted-foreground">{t('bulk.errors.more', { shown: ERROR_TABLE_LIMIT, count: issues.length })}</p>
          )}
          <Button type="button" variant="outline" onClick={downloadErrors}>
            <Download className="mr-2 h-4 w-4" />
            {t('bulk.errors.download')}
          </Button>
        </section>
      )}

      {partition && (phase === 'ready' || phase === 'creating' || phase === 'failed') && (
        <section className="space-y-4" data-testid="bulk-ready">
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>{t('bulk.ready.title', { count: validation?.rows.length ?? 0 })}</AlertTitle>
            <AlertDescription>{t('bulk.ready.body')}</AlertDescription>
          </Alert>

          {partition.conflicts.length > 0 && (
            <div className="space-y-3 rounded-md border p-4" data-testid="bulk-conflicts">
              <p className="font-medium">{t('bulk.existing.title', { count: partition.conflicts.length })}</p>
              <p className="text-sm text-muted-foreground">{t('bulk.existing.body')}</p>
              <p className="font-mono text-xs">
                {partition.conflicts.slice(0, 10).map((c) => c.key).join(', ')}
                {partition.conflicts.length > 10 ? ` +${partition.conflicts.length - 10}` : ''}
              </p>
              <RadioGroup value={mode} onValueChange={(value) => setMode(value as 'stop' | 'skip')}>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="stop" id="bulk-mode-stop" />
                  <Label htmlFor="bulk-mode-stop">{t('bulk.existing.stop')}</Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="skip" id="bulk-mode-skip" />
                  <Label htmlFor="bulk-mode-skip">{t('bulk.existing.skip')}</Label>
                </div>
              </RadioGroup>
            </div>
          )}

          {partition.blocked ? (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{t('bulk.existing.blocked')}</AlertDescription>
            </Alert>
          ) : (
            <p className="text-sm" data-testid="bulk-summary">{t('bulk.summary', { count: partition.toCreate.length })}</p>
          )}

          {failure && (
            <Alert variant="destructive" data-testid="bulk-failure">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('bulk.failed.title')}</AlertTitle>
              <AlertDescription>{t('bulk.failed.body', { message: failure })}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => void handleCreate()}
              disabled={partition.blocked || partition.toCreate.length === 0 || phase === 'creating'}
              data-testid="bulk-create"
            >
              {phase === 'creating' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('bulk.create', { count: partition.toCreate.length })}
            </Button>
            <Button type="button" variant="outline" onClick={reset} disabled={phase === 'creating'}>
              {t('bulk.startOver')}
            </Button>
          </div>
        </section>
      )}

      {phase === 'failed' && !partition && (
        <Alert variant="destructive" data-testid="bulk-failure">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t('bulk.failed.title')}</AlertTitle>
          <AlertDescription>{t('bulk.failed.body', { message: failure })}</AlertDescription>
        </Alert>
      )}

      {phase === 'done' && (
        <section className="space-y-4" data-testid="bulk-done">
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>{t('bulk.done.title', { count: links.length })}</AlertTitle>
            <AlertDescription>
              {t('bulk.done.body')}
              {skipped > 0 ? ` ${t('bulk.done.skipped', { count: skipped })}` : ''}
            </AlertDescription>
          </Alert>
          <div className="space-y-2">
            <h3 className="font-semibold">{t('bulk.done.linksTitle')}</h3>
            <p className="text-sm text-muted-foreground">{t('bulk.done.linksBody')}</p>
            <Button
              type="button"
              data-testid="bulk-download-links"
              onClick={() => saveFile('battery-passport-links.csv', buildLinksCsv(links, delimiter), 'text/csv;charset=utf-8')}
            >
              <Download className="mr-2 h-4 w-4" />
              {t('bulk.done.linksDownload')}
            </Button>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold">{t('bulk.done.qrTitle')}</h3>
            <p className="text-sm text-muted-foreground">{t('bulk.done.qrBody', { size: 2500 })}</p>
            <div className="flex flex-col gap-2">
              {zipParts.map((part, index) => (
                <Button
                  key={part.name}
                  type="button"
                  variant="outline"
                  data-testid={`bulk-download-zip-${index + 1}`}
                  disabled={part.name in zipProgress}
                  onClick={() => void downloadZip(part)}
                >
                  <Download className="mr-2 h-4 w-4" />
                  {part.name in zipProgress
                    ? t('bulk.done.qrWorking', { percent: zipProgress[part.name] })
                    : t('bulk.done.qrPart', { name: part.name, count: part.count, first: part.firstKey, last: part.lastKey })}
                </Button>
              ))}
            </div>
          </div>
          <Button type="button" variant="ghost" onClick={reset}>
            {t('bulk.uploadAnother')}
          </Button>
        </section>
      )}
    </div>
  );
}
