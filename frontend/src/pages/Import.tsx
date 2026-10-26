import { useState, useRef } from'react';
import { Layout } from'../components/Layout/Layout';
import { Button } from'../components/common/Button';
import { Card } from'../components/common/Card';
import { createSample } from'../services/samples';
import { useDocumentTitle } from'../hooks/useDocumentTitle';
import { useAuth } from'../context/AuthContext';
import {
  importHl7,
  importFhir,
  inspectLegacyBackup,
  restoreLegacyBackup,
  type ImportSummary,
  type LegacyInspectionData,
  type LegacyMigrationData,
} from '../services/import';
import { useTranslation } from '../i18n';

interface ImportRow {
 lineNumber: number;
 raw: string;
 status:'pending'|'success'|'error';
 message: string;
 sampleId?: string;
}

function parseCsvRow(line: string): string[] {
 const result: string[] = [];
 let current ='';
 let inQuotes = false;
 for (let i = 0; i < line.length; i++) {
 const ch = line[i];
 if (ch ==='"') {
 if (inQuotes && i + 1 < line.length && line[i + 1] ==='"') {
 current +='"';
 i++;
 } else {
 inQuotes = !inQuotes;
 }
 } else if (ch ===','&& !inQuotes) {
 result.push(current.trim());
 current ='';
 } else {
 current += ch;
 }
 }
 result.push(current.trim());
 return result;
}

export const Import = () => {
 const { t } = useTranslation();
 useDocumentTitle({ module:'Import'});
 const { user } = useAuth();
 const [activeTab, setActiveTab] = useState<'csv' | 'hl7' | 'fhir' | 'legacy'>('csv');

 const [rows, setRows] = useState<ImportRow[]>([]);
 const [importing, setImporting] = useState(false);
 const [fileName, setFileName] = useState('');
 const fileInputRef = useRef<HTMLInputElement>(null);

 const [hl7FileContent, setHl7FileContent] = useState('');
 const [hl7FileName, setHl7FileName] = useState('');
 const [hl7Importing, setHl7Importing] = useState(false);
 const [hl7Result, setHl7Result] = useState<ImportSummary | null>(null);
 const [hl7Error, setHl7Error] = useState('');
 const hl7FileInputRef = useRef<HTMLInputElement>(null);

 const [fhirFileContent, setFhirFileContent] = useState('');
 const [fhirFileName, setFhirFileName] = useState('');
 const [fhirImporting, setFhirImporting] = useState(false);
 const [fhirResult, setFhirResult] = useState<ImportSummary | null>(null);
 const [fhirError, setFhirError] = useState('');
 const fhirFileInputRef = useRef<HTMLInputElement>(null);

  const [csvError, setCsvError] = useState('');

  const [legacyFiles, setLegacyFiles] = useState<string[]>([
    'c:\\Users\\Kemmy\\Desktop\\Patients31.mdb',
  ]);
  const [newFilePath, setNewFilePath] = useState('');
  const [legacyInspecting, setLegacyInspecting] = useState(false);
  const [legacyInspection, setLegacyInspection] = useState<LegacyInspectionData | null>(null);
  const [legacyInspectError, setLegacyInspectError] = useState('');

  const [legacyLimit, setLegacyLimit] = useState<number>(0);
  const [legacyDateFrom, setLegacyDateFrom] = useState('');
  const [legacyDateTo, setLegacyDateTo] = useState('');
  const [legacyDryRun, setLegacyDryRun] = useState(false);
  const [smartDedup, setSmartDedup] = useState(true);
  const [mergePhone, setMergePhone] = useState(true);
  const [mergeNameDob, setMergeNameDob] = useState(true);
  const [enrichMissing, setEnrichMissing] = useState(true);
  const [reuseCatalog, setReuseCatalog] = useState(true);
  const [windowHours, setWindowHours] = useState(24);

  const [legacyRestoring, setLegacyRestoring] = useState(false);
  const [legacyResult, setLegacyResult] = useState<LegacyMigrationData | null>(null);
  const [legacyRestoreError, setLegacyRestoreError] = useState('');
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);

 const canImport = user?.role === 'ADMIN' || user?.role === 'OPERATOR';

 const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 if (!file) return;
 if (file.size > 5 * 1024 * 1024) {
 setCsvError(t('import.fileTooLarge'));
 setFileName('');
 setRows([]);
 if (fileInputRef.current) fileInputRef.current.value = '';
 return;
 }
 setCsvError('');
 setFileName(file.name);
 setRows([]);

 const reader = new FileReader();
 reader.onload = (evt) => {
 const rawText = (evt.target?.result as string).replace(/^\uFEFF/, '');
 const allLines = rawText.split(/\r?\n/).filter(l => l.trim() !== '');
 const firstLower = allLines[0]?.toLowerCase() ?? '';
 const lines = (firstLower.startsWith('sample_id') || firstLower === 'id,patient_id' || firstLower.startsWith('id,patient_id'))
 ? allLines.slice(1)
 : allLines;
 if (lines.length > 10000) {
 setCsvError(t('import.tooManyRows'));
 setFileName('');
 setRows([]);
 if (fileInputRef.current) fileInputRef.current.value = '';
 return;
 }
 const parsed: ImportRow[] = lines.map((line, i) => ({
 lineNumber: i + 1,
 raw: line,
 status: 'pending',
 message: '',
 }));
 setRows(parsed);
 };
 reader.onerror = () => {
 setCsvError(t('import.fileReadError'));
 setFileName('');
 setRows([]);
 if (fileInputRef.current) fileInputRef.current.value = '';
 };
 reader.readAsText(file);
 };

 const handleImport = async () => {
 if (rows.length === 0) return;
 setImporting(true);

 const updated = [...rows];
 for (let i = 0; i < updated.length; i++) {
 const row = updated[i];
 const cols = parseCsvRow(row.raw);

 if (cols.length < 2) {
 updated[i] = { ...row, status: 'error', message: t('import.minColumnsError') };
 setRows([...updated]);
 continue;
 }

 const [sampleId, patientId, patientName = '', description = ''] = cols;
 if (!sampleId || !patientId) {
 updated[i] = { ...row, status: 'error', message: t('import.missingFieldsError') };
 setRows([...updated]);
 continue;
 }

 try {
 const created = await createSample({
 sample_id: sampleId,
 patient_id: patientId,
 patient_name: patientName,
 description,
 status: 'REGISTERED',
 });
 updated[i] = { ...row, status: 'success', message: t('import.imported'), sampleId: created.sample_id };
 } catch (err: unknown) {
 let msg = t('import.importError');
 if (err && typeof err === 'object' && 'response' in err) {
 const r = err as { response?: { data?: { error?: { message?: string } } } };
 msg = r.response?.data?.error?.message ?? msg;
 } else if (err instanceof Error) {
 msg = err.message;
 }
 updated[i] = { ...row, status: 'error', message: msg };
 }
 setRows([...updated]);
 }
 setImporting(false);
 };

 const handleReset = () => {
 setRows([]);
 setFileName('');
 setCsvError('');
 if (fileInputRef.current) fileInputRef.current.value = '';
 };

 const handleHl7FileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 if (!file) return;
 if (file.size > 5 * 1024 * 1024) {
 setHl7Error(t('import.fileTooLarge'));
 setHl7FileContent('');
 setHl7FileName('');
 if (hl7FileInputRef.current) hl7FileInputRef.current.value = '';
 return;
 }
 const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
 if (!['.hl7', '.txt'].includes(ext) && file.type !== 'text/plain') {
 setHl7Error(t('import.invalidFormatHl7'));
 setHl7FileContent('');
 setHl7FileName('');
 if (hl7FileInputRef.current) hl7FileInputRef.current.value = '';
 return;
 }
 setHl7FileName(file.name);
 setHl7Result(null);
 setHl7Error('');

 const reader = new FileReader();
 reader.onload = (evt) => {
 setHl7FileContent((evt.target?.result as string) ?? '');
 };
 reader.onerror = () => { setHl7Error(t('import.fileReadError')); setHl7FileName(''); setHl7FileContent(''); };
 reader.readAsText(file);
 };

 const handleHl7Import = async () => {
 if (!hl7FileContent) return;
 setHl7Importing(true);
 setHl7Error('');
 setHl7Result(null);
 try {
 const result = await importHl7(hl7FileContent);
 setHl7Result(result);
 } catch (err: unknown) {
 let msg = t('import.importError');
 if (err && typeof err === 'object' && 'response' in err) {
 const r = err as { response?: { data?: { error?: { message?: string } } } };
 msg = r.response?.data?.error?.message ?? msg;
 } else if (err instanceof Error) {
 msg = err.message;
 }
 setHl7Error(msg);
 } finally {
 setHl7Importing(false);
 }
 };

 const handleFhirFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 if (!file) return;
 if (file.size > 5 * 1024 * 1024) {
 setFhirError(t('import.fileTooLarge'));
 setFhirFileContent('');
 setFhirFileName('');
 if (fhirFileInputRef.current) fhirFileInputRef.current.value = '';
 return;
 }
 if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
 setFhirError(t('import.invalidFormatFhir'));
 setFhirFileContent('');
 setFhirFileName('');
 if (fhirFileInputRef.current) fhirFileInputRef.current.value = '';
 return;
 }
 setFhirFileName(file.name);
 setFhirResult(null);
 setFhirError('');

 const reader = new FileReader();
 reader.onload = (evt) => {
 setFhirFileContent((evt.target?.result as string) ?? '');
 };
 reader.onerror = () => { setFhirError(t('import.fileReadError')); setFhirFileName(''); setFhirFileContent(''); };
 reader.readAsText(file);
 };

 const handleFhirImport = async () => {
 if (!fhirFileContent) return;
 setFhirImporting(true);
 setFhirError('');
 setFhirResult(null);
 try {
 const result = await importFhir(fhirFileContent);
 setFhirResult(result);
 } catch (err: unknown) {
 let msg = t('import.importError');
 if (err && typeof err === 'object' && 'response' in err) {
 const r = err as { response?: { data?: { error?: { message?: string } } } };
 msg = r.response?.data?.error?.message ?? msg;
 } else if (err instanceof Error) {
 msg = err.message;
 }
 setFhirError(msg);
 } finally {
 setFhirImporting(false);
 }
 };

  const addLegacyFile = (pathToAdd: string) => {
    const cleaned = pathToAdd.trim();
    if (!cleaned) return;
    const parts = cleaned.split(/[\r\n;]+/).map(p => p.trim()).filter(Boolean);
    setLegacyFiles(prev => {
      const set = new Set(prev);
      for (const p of parts) set.add(p);
      return Array.from(set);
    });
    setNewFilePath('');
  };

  const removeLegacyFile = (index: number) => {
    setLegacyFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleLegacyInspect = async () => {
    const filesToInspect = [...legacyFiles];
    if (newFilePath.trim() && !filesToInspect.includes(newFilePath.trim())) {
      filesToInspect.push(newFilePath.trim());
      setLegacyFiles(filesToInspect);
      setNewFilePath('');
    }
    if (filesToInspect.length === 0) {
      setLegacyInspectError(t('import.selectValidMdb'));
      return;
    }
    setLegacyInspecting(true);
    setLegacyInspectError('');
    setLegacyResult(null);
    try {
      const data = await inspectLegacyBackup(filesToInspect);
      setLegacyInspection(data);
    } catch (err: unknown) {
      let msg = t('import.importError');
      if (err && typeof err === 'object' && 'response' in err) {
        const r = err as { response?: { data?: { error?: { message?: string; hint?: string } } } };
        const e = r.response?.data?.error;
        msg = e?.hint ? `${e.message || msg} (${e.hint})` : (e?.message ?? msg);
      } else if (err instanceof Error) {
        if (err.message.includes('timeout')) {
          msg = t('import.inspectTimeout') || 'استغرقت عملية فحص قواعد البيانات وقتاً أطول من المتوقع في المتصفح. يرجى إعادة المحاولة.';
        } else {
          msg = err.message;
        }
      }
      setLegacyInspectError(msg);
    } finally {
      setLegacyInspecting(false);
    }
  };

  const handleLegacyRestore = async () => {
    const filesToRestore = [...legacyFiles];
    if (newFilePath.trim() && !filesToRestore.includes(newFilePath.trim())) {
      filesToRestore.push(newFilePath.trim());
      setLegacyFiles(filesToRestore);
      setNewFilePath('');
    }
    if (filesToRestore.length === 0) {
      setLegacyRestoreError(t('import.selectValidMdb'));
      return;
    }
    setLegacyRestoring(true);
    setLegacyRestoreError('');
    try {
      const data = await restoreLegacyBackup({
        file_paths: filesToRestore,
        limit: legacyLimit > 0 ? legacyLimit : undefined,
        date_from: legacyDateFrom || undefined,
        date_to: legacyDateTo || undefined,
        dry_run: legacyDryRun,
        smart_dedup: smartDedup,
        merge_by_phone: mergePhone,
        merge_by_name_dob: mergeNameDob,
        visit_window_hours: windowHours,
        enrich_missing_patient_data: enrichMissing,
        reuse_existing_catalog: reuseCatalog,
      });
      setLegacyResult(data);
      setShowRestoreConfirm(false);
    } catch (err: unknown) {
      let msg = t('import.migrationFailed');
      if (err && typeof err === 'object' && 'response' in err) {
        const r = err as { response?: { data?: { error?: { message?: string; hint?: string } } } };
        const e = r.response?.data?.error;
        msg = e?.hint ? `${e.message || msg} (${e.hint})` : (e?.message ?? msg);
      } else if (err instanceof Error) {
        if (err.message.includes('timeout')) {
          msg = t('import.migrationTimeout') || 'استغرقت عملية ترحيل ومعالجة البيانات وقتاً أطول من المتوقع في المتصفح. يمكنك متابعة العملية أو إعادة المحاولة.';
        } else {
          msg = err.message;
        }
      }
      setLegacyRestoreError(msg);
    } finally {
      setLegacyRestoring(false);
    }
  };

 const successCount = rows.filter(r => r.status === 'success').length;
 const errorCount = rows.filter(r => r.status === 'error').length;
 const pendingCount = rows.filter(r => r.status === 'pending').length;
 const isDone = rows.length > 0 && pendingCount === 0 && !importing;

 return (
 <Layout>
 <div className="space-y-6">
 <div className="border-b border-slate-200">
 <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-4">{t('nav.import')}</h1>
 <div className="flex gap-6">
 <button
 onClick={() => setActiveTab('csv')}
 className={`pb-4 text-sm font-bold tracking-wider uppercase border-b-2 transition-colors ${
 activeTab === 'csv'
 ? 'border-blue-600 text-slate-800'
 : 'border-transparent text-slate-500 hover:text-slate-800'
 }`}
 >
 {t('import.csvImport')}
 </button>
 <button
 onClick={() => setActiveTab('hl7')}
 className={`pb-4 text-sm font-bold tracking-wider uppercase border-b-2 transition-colors ${
 activeTab === 'hl7'
 ? 'border-blue-600 text-slate-800'
 : 'border-transparent text-slate-500 hover:text-slate-800'
 }`}
 >
 {t('import.hl7Tab')}
 </button>
 <button
 onClick={() => setActiveTab('fhir')}
 className={`pb-4 text-sm font-bold tracking-wider uppercase border-b-2 transition-colors ${
 activeTab === 'fhir'
 ? 'border-blue-600 text-slate-800'
 : 'border-transparent text-slate-500 hover:text-slate-800'
 }`}
 >
 {t('import.fhirTab')}
 </button>
 <button
 onClick={() => setActiveTab('legacy')}
 className={`pb-4 text-sm font-bold tracking-wider uppercase border-b-2 transition-colors ${
 activeTab === 'legacy'
 ? 'border-blue-600 text-slate-800'
 : 'border-transparent text-slate-500 hover:text-slate-800'
 }`}
 >
 {t('import.legacyTab')}
 </button>
 </div>
 </div>

 {!canImport && (
 <div className="bg-orange-50 border border-orange-200 rounded p-4">
 <p className="text-orange-800 text-sm">{t('import.adminOnly')}</p>
 </div>
 )}

 {canImport && activeTab === 'csv' && (
 <Card className="p-6 space-y-5">
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-2">{t('import.selectCsvFile')}</label>
 <div
 className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/20 transition-all"
 onClick={() => fileInputRef.current?.click()}
 onDragOver={e => e.preventDefault()}
 onDrop={e => {
 e.preventDefault();
 const file = e.dataTransfer.files?.[0];
 if (file) {
 const fakeEvt = { target: { files: e.dataTransfer.files } } as React.ChangeEvent<HTMLInputElement>;
 handleFileChange(fakeEvt);
 }
 }}
 >
 <svg className="w-10 h-10 text-gray-400 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
 </svg>
 {fileName ? (
 <p className="text-sm font-medium text-blue-600">{fileName}</p>
 ) : (
 <p className="text-sm text-gray-500">{t('import.dragCsvHere')}</p>
 )}
 </div>
 <input
 ref={fileInputRef}
 type="file"
 accept=".csv,text/csv"
 className="hidden"
 onChange={handleFileChange}
 />
 </div>

 {csvError && (
 <p className="text-sm text-red-700 font-medium">{csvError}</p>
 )}

 {rows.length > 0 && (
 <div className="space-y-3">
 <div className="flex items-center justify-between">
 <p className="text-sm text-gray-600">
 <span className="font-medium">{rows.length}</span> {t('import.rowsLoaded')}
 {isDone && (
 <span className="ml-3">
 <span className="text-green-600 font-medium">{successCount} {t('import.success')}</span>
 {errorCount > 0 && <span className="text-red-600 font-medium ml-2">{errorCount} {t('import.errors')}</span>}
 </span>
 )}
 </p>
 <div className="flex gap-2">
 <Button variant="secondary" size="sm" onClick={handleReset} disabled={importing}>
 {t('import.reset')}
 </Button>
 {!isDone && (
 <Button variant="primary" size="sm" onClick={handleImport} disabled={importing || pendingCount === 0}>
 {importing ? t('import.importingN').replace('{current}', (successCount + errorCount).toString()).replace('{total}', rows.length.toString()) : t('import.importNRows').replace('{n}', rows.length.toString())}
 </Button>
 )}
 </div>
 </div>

 <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-96">
 <table className="min-w-full text-sm">
 <thead className="bg-slate-50/90 sticky top-0 border-b border-slate-200">
 <tr>
 <th className="px-4 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 w-12">#</th>
 <th className="px-4 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">{t('import.row')}</th>
 <th className="px-4 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 w-24">{t('common.status')}</th>
 <th className="px-4 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">{t('import.message')}</th>
 </tr>
 </thead>
 <tbody>
 {rows.map(row => (
 <tr key={row.lineNumber} className={
 row.status === 'success' ? 'bg-green-50' :
 row.status === 'error' ? 'bg-red-50' :
 ''
 }>
 <td className="px-4 py-2 font-mono text-slate-500 border-b border-slate-100">{row.lineNumber}</td>
 <td className="px-4 py-2 font-mono text-xs text-slate-800 border-b border-slate-100 max-w-xs truncate">{row.raw}</td>
 <td className="px-4 py-2 border-b border-slate-100">
 {row.status === 'success' && <span className="text-green-700 font-bold text-xs">✓ {t('common.success')}</span>}
 {row.status === 'error' && <span className="text-red-700 font-bold text-xs">✗ {t('common.error')}</span>}
 {row.status === 'pending' && <span className="text-gray-400 text-xs">—</span>}
 </td>
 <td className="px-4 py-2 text-xs border-b border-slate-100 text-gray-600">
 {row.status === 'success' && row.sampleId ? `ID: ${row.sampleId}` : row.message}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 </div>
 )}
  </Card>
 )}

 {canImport && activeTab === 'hl7' && (
 <Card className="p-6 space-y-5">
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-2">{t('import.selectHl7File')}</label>
 <div
 className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/20 transition-all"
 onClick={() => hl7FileInputRef.current?.click()}
 onDragOver={e => e.preventDefault()}
 onDrop={e => {
 e.preventDefault();
 const file = e.dataTransfer.files?.[0];
 if (file) {
 const fakeEvt = { target: { files: e.dataTransfer.files } } as React.ChangeEvent<HTMLInputElement>;
 handleHl7FileChange(fakeEvt);
 }
 }}
 >
 <svg className="w-10 h-10 text-gray-400 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
 </svg>
 {hl7FileName ? (
 <p className="text-sm font-medium text-blue-600">{hl7FileName}</p>
 ) : (
 <p className="text-sm text-gray-500">{t('import.dragHl7Here')}</p>
 )}
 </div>
 <input
 ref={hl7FileInputRef}
 type="file"
 accept=".hl7,.txt,text/plain"
 className="hidden"
 onChange={handleHl7FileChange}
 />
 </div>

 {hl7FileName && (
 <div className="flex items-center justify-between">
 <p className="text-sm text-gray-600">{hl7FileName} {t('import.fileSelected')}</p>
 <Button
 variant="primary"
 size="sm"
 onClick={handleHl7Import}
 disabled={hl7Importing || !hl7FileContent}
 >
 {hl7Importing ? t('import.importing') : t('import.importHl7')}
 </Button>
 </div>
 )}

 {hl7Result && (
 <p className="text-sm text-green-700 font-medium">
 {t('import.importStats').replace('{samples}', hl7Result.imported.samples.toString()).replace('{orders}', hl7Result.imported.orders.toString()).replace('{results}', hl7Result.imported.results.toString())}
 </p>
 )}

 {hl7Error && (
 <p className="text-sm text-red-700 font-medium">{hl7Error}</p>
 )}
  </Card>
 )}

 {canImport && activeTab === 'fhir' && (
 <Card className="p-6 space-y-5">
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-2">{t('import.selectFhirFile')}</label>
 <div
 className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/20 transition-all"
 onClick={() => fhirFileInputRef.current?.click()}
 onDragOver={e => e.preventDefault()}
 onDrop={e => {
 e.preventDefault();
 const file = e.dataTransfer.files?.[0];
 if (file) {
 const fakeEvt = { target: { files: e.dataTransfer.files } } as React.ChangeEvent<HTMLInputElement>;
 handleFhirFileChange(fakeEvt);
 }
 }}
 >
 <svg className="w-10 h-10 text-gray-400 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
 </svg>
 {fhirFileName ? (
 <p className="text-sm font-medium text-blue-600">{fhirFileName}</p>
 ) : (
 <p className="text-sm text-gray-500">{t('import.dragFhirHere')}</p>
 )}
 </div>
 <input
 ref={fhirFileInputRef}
 type="file"
 accept=".json,application/json"
 className="hidden"
 onChange={handleFhirFileChange}
 />
 </div>

 {fhirFileName && (
 <div className="flex items-center justify-between">
 <p className="text-sm text-gray-600">{fhirFileName} {t('import.fileSelected')}</p>
 <Button
 variant="primary"
 size="sm"
 onClick={handleFhirImport}
 disabled={fhirImporting || !fhirFileContent}
 >
 {fhirImporting ? t('import.importing') : t('import.importFhir')}
 </Button>
 </div>
 )}

 {fhirResult && (
 <p className="text-sm text-green-700 font-medium">
 {t('import.importStats').replace('{samples}', fhirResult.imported.samples.toString()).replace('{orders}', fhirResult.imported.orders.toString()).replace('{results}', fhirResult.imported.results.toString())}
 </p>
 )}

 {fhirError && (
 <p className="text-sm text-red-700 font-medium">{fhirError}</p>
 )}
  </Card>
 )}

  {canImport && activeTab === 'legacy' && (
   <div className="space-y-6">
    {/* Card 1: Configuration & Multi-File Selection */}
    <Card className="p-6 space-y-6">
     <div>
      <div className="flex items-center justify-between">
       <div>
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
         <span className="p-1.5 bg-blue-50 text-blue-700 rounded-lg">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7v10c0 2 1.5 3 3.5 3h9c2 0 3.5-1 3.5-3V7c0-2-1.5-3-3.5-3h-9C5.5 4 4 5 4 7zm0 5h16M4 11h16M8 4v16" />
          </svg>
         </span>
         {t('import.legacyBackupTitle')}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
         {t('import.legacyBackupSubtitle')}
        </p>
       </div>
       <div className="flex items-center gap-2">
        {legacyFiles.length > 1 && (
         <span className="px-3 py-1 text-xs font-bold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
          {legacyFiles.length} Databases Selected
         </span>
        )}
        <span className="px-3 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
         ISO 15189 Smart Deduplication
        </span>
       </div>
      </div>
     </div>

     <div className="space-y-4">
      <div>
       <label className="block text-sm font-medium text-slate-700 mb-1">
        {t('import.uploadMultipleFiles')}
       </label>
       <div className="flex gap-2">
        <input
         type="text"
         value={newFilePath}
         onChange={(e) => setNewFilePath(e.target.value)}
         onKeyDown={(e) => {
          if (e.key === 'Enter') {
           e.preventDefault();
           addLegacyFile(newFilePath);
          }
         }}
         placeholder={t('import.legacyFilePathPlaceholder')}
         className="flex-1 px-4 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono bg-white text-slate-900"
        />
        <Button
         variant="secondary"
         onClick={() => addLegacyFile(newFilePath)}
         disabled={!newFilePath.trim()}
         className="whitespace-nowrap"
        >
         {t('import.addAnotherFile')}
        </Button>
        <Button
         variant="primary"
         onClick={handleLegacyInspect}
         disabled={legacyInspecting || (legacyFiles.length === 0 && !newFilePath.trim())}
         className="flex items-center gap-2 whitespace-nowrap"
        >
         {legacyInspecting ? (
          <>
           <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
           </svg>
           {t('import.analyzing')}
          </>
         ) : (
          <>
           <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
           </svg>
           {t('import.analyzeBackup')}
          </>
         )}
        </Button>
       </div>

       <div className="flex items-center gap-2 mt-2">
        <span className="text-xs text-slate-400">{t('import.quickSelect')}</span>
        <button
         type="button"
         onClick={() => addLegacyFile('C:\\Users\\Kemmy\\Desktop\\Patients31.mdb')}
         className="text-xs text-blue-600 hover:text-blue-800 underline font-mono"
        >
         + Patients31.mdb (Desktop)
        </button>
        <span className="text-slate-300">|</span>
        <button
         type="button"
         onClick={() => addLegacyFile('C:\\Users\\Kemmy\\Desktop\\Patients31_copy.mdb')}
         className="text-xs text-indigo-600 hover:text-indigo-800 underline font-mono"
        >
         + Patients31_copy.mdb (Overlap Test)
        </button>
       </div>
      </div>

      {/* List of Configured Files */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
       <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
        Configured Backup Databases ({legacyFiles.length})
       </div>
       {legacyFiles.length === 0 ? (
        <div className="p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-xs text-slate-400 text-center">
         No backup files added yet. Enter a path above or select a preset.
        </div>
       ) : (
        <div className="grid grid-cols-1 gap-2">
         {legacyFiles.map((fPath, idx) => (
          <div
           key={idx}
           className="flex items-center justify-between p-3 bg-slate-50 hover:bg-blue-50/30 rounded-lg border border-slate-200/80 transition-colors"
          >
           <div className="flex items-center gap-3 overflow-hidden">
            <span className="px-2 py-0.5 text-xs font-bold rounded bg-slate-200 text-slate-700">
             #{idx + 1}
            </span>
            <svg className="w-4 h-4 text-slate-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
             <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
            </svg>
            <span className="text-xs font-mono text-slate-800 truncate" title={fPath}>
             {fPath}
            </span>
           </div>
           <button
            type="button"
            onClick={() => removeLegacyFile(idx)}
            className="text-slate-400 hover:text-red-600 p-1 rounded transition-colors text-xs font-bold"
            title={t('import.removeFile')}
           >
            ✕
           </button>
          </div>
         ))}
        </div>
       )}
      </div>

      {legacyFiles.length > 1 && (
       <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-start gap-2.5">
        <span className="p-1 bg-blue-100 rounded text-blue-700 shrink-0 font-bold">⚡</span>
        <div>
         <span className="font-bold">{t('import.multiFileSummary')} ({legacyFiles.length} files): </span>
         {t('import.duplicatesAvoidedNotice')}
        </div>
       </div>
      )}

      {legacyInspectError && (
       <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-start gap-2">
        <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
         <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
        </svg>
        <span>{legacyInspectError}</span>
       </div>
      )}
     </div>
    </Card>

    {/* Card 2: Inspection Metrics Display */}
    {legacyInspection && (
     <div className="space-y-6">
      {/* Cross-File Deduplication Overlap Card */}
      {(legacyInspection.is_multi_file || (legacyInspection.file_count && legacyInspection.file_count > 1)) && (
       <div className="p-4 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-indigo-200 rounded-xl space-y-3">
        <div className="flex items-center justify-between">
         <div className="flex items-center gap-2">
          <span className="p-1.5 bg-indigo-600 text-white rounded-lg shadow-sm">
           <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
           </svg>
          </span>
          <h4 className="text-sm font-bold text-slate-900">
           {t('import.smartDeduplication')} &mdash; {legacyInspection.file_count ?? legacyFiles.length} Databases Correlated
          </h4>
         </div>
         <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
          Anti-Redundancy Verified
         </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
         <div className="p-3 bg-white/90 rounded-lg border border-indigo-100">
          <div className="text-xs text-slate-500">{t('import.crossFileDuplicatesFound')}</div>
          <div className="text-xl font-extrabold text-indigo-700 mt-1 flex items-baseline gap-2">
           <span>{(legacyInspection.cross_file_duplicates_detected ?? 0).toLocaleString()}</span>
           <span className="text-xs font-normal text-slate-500">patients</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 leading-tight">
           Detected in multiple databases. Will be merged into unified canonical profiles.
          </p>
         </div>
         <div className="p-3 bg-white/90 rounded-lg border border-indigo-100">
          <div className="text-xs text-slate-500">Redundancy Avoidance Policy</div>
          <div className="text-sm font-bold text-slate-800 mt-1 flex items-center gap-1.5 text-emerald-700">
           <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
           </svg>
           Non-Destructive Safe Enrichment
          </div>
          <p className="text-[11px] text-slate-500 mt-1 leading-tight">
           Preserves primary patient data; fills empty phone/physician fields; skips identical test measurements.
          </p>
         </div>
        </div>

        {/* Per-File Breakdown if provided */}
        {legacyInspection.files && legacyInspection.files.length > 0 && (
         <div className="pt-2">
          <div className="text-xs font-semibold text-slate-700 mb-1.5">
           {t('import.multiFileBreakdown')}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
           <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold">
             <tr>
              <th className="px-3 py-2 text-left">Database</th>
              <th className="px-3 py-2 text-right">Size</th>
              <th className="px-3 py-2 text-right">Patients</th>
              <th className="px-3 py-2 text-right">Test Results</th>
              <th className="px-3 py-2 text-center">Date Range</th>
             </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
             {legacyInspection.files.map((f, i) => (
              <tr key={i} className="hover:bg-slate-50/50">
               <td className="px-3 py-2 font-medium text-slate-800">{f.file_name}</td>
               <td className="px-3 py-2 text-right text-slate-600">{f.file_size_mb} MB</td>
               <td className="px-3 py-2 text-right text-blue-600 font-bold">{f.patients_count.toLocaleString()}</td>
               <td className="px-3 py-2 text-right text-emerald-600 font-bold">{f.test_results_count.toLocaleString()}</td>
               <td className="px-3 py-2 text-center text-slate-500 font-sans">
                {f.date_range.min || 'N/A'} &rarr; {f.date_range.max || 'N/A'}
               </td>
              </tr>
             ))}
            </tbody>
           </table>
          </div>
         </div>
        )}
       </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
       <Card className="p-4 bg-gradient-to-br from-blue-50/50 to-indigo-50/30 border-blue-100">
        <div className="text-xs font-semibold uppercase text-blue-600 tracking-wider">
         {t('import.totalPatients')}
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
         {legacyInspection.patients_count.toLocaleString()}
        </div>
        <div className="text-xs text-slate-500 mt-1">
         Total patient records across backups
        </div>
       </Card>

       <Card className="p-4 bg-gradient-to-br from-emerald-50/50 to-teal-50/30 border-emerald-100">
        <div className="text-xs font-semibold uppercase text-emerald-600 tracking-wider">
         {t('import.totalResults')}
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
         {legacyInspection.test_results_count.toLocaleString()}
        </div>
        <div className="text-xs text-slate-500 mt-1">
         Historical analytical reports
        </div>
       </Card>

       <Card className="p-4 bg-gradient-to-br from-violet-50/50 to-purple-50/30 border-violet-100">
        <div className="text-xs font-semibold uppercase text-violet-600 tracking-wider">
         {t('import.totalCatalog')}
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
         {legacyInspection.test_catalog_count.toLocaleString()}
        </div>
        <div className="text-xs text-slate-500 mt-1">
         + {legacyInspection.profiles_count} Test Profiles
        </div>
       </Card>

       <Card className="p-4 bg-gradient-to-br from-amber-50/50 to-orange-50/30 border-amber-100">
        <div className="text-xs font-semibold uppercase text-amber-600 tracking-wider">
         {t('import.referringDoctors')}
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
         {legacyInspection.referring_doctors_count.toLocaleString()}
        </div>
        <div className="text-xs text-slate-500 mt-1">
         Clinics & doctors
        </div>
       </Card>
      </div>

      {/* System & Date Overview */}
      <Card className="p-5">
       <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider mb-3">
        {t('import.backupOverview')}
       </h3>
       <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div className="p-3 bg-slate-50 rounded-lg">
         <span className="text-xs text-slate-500 block">{t('import.systemType')}</span>
         <span className="font-semibold text-slate-800">{legacyInspection.system_type}</span>
        </div>
        <div className="p-3 bg-slate-50 rounded-lg">
         <span className="text-xs text-slate-500 block">{t('import.labName')}</span>
         <span className="font-semibold text-slate-800">{legacyInspection.lab_name} ({legacyInspection.file_size_mb} MB)</span>
        </div>
        <div className="p-3 bg-slate-50 rounded-lg">
         <span className="text-xs text-slate-500 block">{t('import.dateRange')}</span>
         <span className="font-semibold text-slate-800">
          {legacyInspection.date_range.min || 'N/A'} &rarr; {legacyInspection.date_range.max || 'N/A'}
         </span>
        </div>
       </div>
      </Card>

      {/* Diagnostic Panels Breakdown */}
      <Card className="p-5">
       <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider mb-3 flex items-center justify-between">
        <span>{t('import.diagnosticPanels')}</span>
        <span className="text-xs text-slate-500 font-normal">
         20 Dedicated Specialized Analytical Tables
        </span>
       </h3>
       <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
        {Object.entries(legacyInspection.panels).map(([panelKey, count]) => (
         <div
          key={panelKey}
          className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-blue-50/50 rounded-lg border border-slate-200/70 transition-colors"
         >
          <span className="text-xs font-medium text-slate-700 capitalize font-mono">{panelKey}</span>
          <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-blue-100 text-blue-800">
           {count.toLocaleString()}
          </span>
         </div>
        ))}
       </div>
      </Card>

      {/* Card 3: Migration Configuration Form */}
      <Card className="p-6 space-y-6">
       <h3 className="text-base font-bold text-slate-900">
        {t('import.migrationOptions')}
       </h3>

       {/* Smart Anti-Redundancy & Identity Resolution Controls */}
       <div className="p-4 bg-gradient-to-br from-blue-50/70 to-indigo-50/50 border border-blue-200 rounded-xl space-y-3">
        <div className="flex items-center justify-between">
         <div className="flex items-center gap-2">
          <input
           type="checkbox"
           id="smartDedupToggle"
           checked={smartDedup}
           onChange={(e) => setSmartDedup(e.target.checked)}
           className="rounded border-blue-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
          />
          <label htmlFor="smartDedupToggle" className="text-sm font-bold text-slate-900 cursor-pointer">
           {t('import.enableSmartDedup')}
          </label>
         </div>
         <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
          Smart Clinical Identity
         </span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
         {t('import.smartDeduplicationDesc')}
        </p>

        {smartDedup && (
         <div className="pt-2 border-t border-blue-200/60 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-slate-700">
           <input
            type="checkbox"
            checked={mergePhone}
            onChange={(e) => setMergePhone(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
           />
           <span>{t('import.matchByPhone')}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-slate-700">
           <input
            type="checkbox"
            checked={mergeNameDob}
            onChange={(e) => setMergeNameDob(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
           />
           <span>{t('import.matchByNameDob')}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-slate-700">
           <input
            type="checkbox"
            checked={enrichMissing}
            onChange={(e) => setEnrichMissing(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
           />
           <span>{t('import.enrichMissingData')}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-slate-700">
           <input
            type="checkbox"
            checked={reuseCatalog}
            onChange={(e) => setReuseCatalog(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
           />
           <span>{t('import.reuseExistingCatalog')}</span>
          </label>
          <div className="sm:col-span-2 flex items-center gap-3 pt-1">
           <label className="text-slate-700 font-medium">
            {t('import.visitWindowHours')}:
           </label>
           <input
            type="number"
            min="1"
            max="168"
            value={windowHours}
            onChange={(e) => setWindowHours(Math.max(1, parseInt(e.target.value) || 24))}
            className="w-20 px-2 py-1 border border-slate-300 rounded text-xs bg-white text-slate-800 font-mono"
           />
           <span className="text-[11px] text-slate-500">
            (Reuses orders & visits created within this time window)
           </span>
          </div>
         </div>
        )}
       </div>

       <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
         <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
          {t('import.limitRecords')}
         </label>
         <input
          type="number"
          min="0"
          value={legacyLimit}
          onChange={(e) => setLegacyLimit(Math.max(0, parseInt(e.target.value) || 0))}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-slate-900"
         />
         <span className="text-xs text-slate-400 mt-1 block">Set 0 to import all {legacyInspection.patients_count.toLocaleString()} patients</span>
        </div>

        <div>
         <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
          {t('import.dateFrom')}
         </label>
         <input
          type="text"
          placeholder="2024-01-01"
          value={legacyDateFrom}
          onChange={(e) => setLegacyDateFrom(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-slate-900 font-mono"
         />
        </div>

        <div>
         <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
          {t('import.dateTo')}
         </label>
         <input
          type="text"
          placeholder="2025-12-31"
          value={legacyDateTo}
          onChange={(e) => setLegacyDateTo(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white text-slate-900 font-mono"
         />
        </div>
       </div>

       <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
        <input
         type="checkbox"
         id="legacyDryRun"
         checked={legacyDryRun}
         onChange={(e) => setLegacyDryRun(e.target.checked)}
         className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
        />
        <label htmlFor="legacyDryRun" className="text-sm font-medium text-slate-700 cursor-pointer">
         {t('import.dryRun')}
        </label>
       </div>

       {legacyRestoreError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
         {legacyRestoreError}
        </div>
       )}

       <div className="pt-3 flex items-center justify-between">
        <p className="text-xs text-slate-500">
         * All migrated records are tagged with legacy IDs and logged under ISO 15189 compliance trail.
        </p>
        <Button
         variant="primary"
         onClick={() => {
          if (legacyDryRun) {
           handleLegacyRestore();
          } else {
           setShowRestoreConfirm(true);
          }
         }}
         disabled={legacyRestoring}
         className="px-6 py-2.5 font-bold shadow-md hover:shadow-lg transition-all"
        >
         {legacyRestoring ? (
          <>
           <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
           </svg>
           {t('import.restoring')}
          </>
         ) : (
          t('import.restoreAndMigrate')
         )}
        </Button>
       </div>
      </Card>
     </div>
    )}

    {/* Confirmation Modal */}
    {showRestoreConfirm && (
     <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
       <div className="flex items-center gap-3 text-amber-600">
        <span className="p-2.5 bg-amber-50 rounded-xl border border-amber-100">
         <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
         </svg>
        </span>
        <h3 className="text-lg font-bold text-slate-900">{t('import.confirmRestoreTitle')}</h3>
       </div>

       <div className="space-y-2">
        <p className="text-sm text-slate-600 leading-relaxed">
         You are about to migrate {legacyFiles.length} legacy databases into ISIS Lab:
        </p>
        <div className="max-h-28 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
         {legacyFiles.map((p, i) => (
          <div key={i} className="text-xs font-mono text-slate-700 truncate">
           #{i + 1}: {p}
          </div>
         ))}
        </div>
       </div>

       {smartDedup ? (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-start gap-2">
         <span className="text-blue-600 font-bold shrink-0">✓</span>
         <span>
          <strong>Smart Deduplication Active:</strong> Repeated patients across all {legacyFiles.length} databases will be merged seamlessly without creating duplicates. Duplicate test results within the visit window will be skipped.
         </span>
        </div>
       ) : (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
         <span className="text-amber-600 font-bold shrink-0">⚠️</span>
         <span>
          <strong>Smart Deduplication Disabled:</strong> Files will be migrated raw; common patient records may create duplicates.
         </span>
        </div>
       )}

       <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100 leading-normal">
        {t('import.confirmRestoreSafety')}
       </p>

       {legacyRestoring && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-3 text-sm text-blue-700 animate-pulse">
         <svg className="animate-spin h-5 w-5 text-blue-600 shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
         </svg>
         <span className="font-semibold text-xs sm:text-sm">{t('import.migratingPleaseWait')}</span>
        </div>
       )}

       {legacyRestoreError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-700 space-y-1">
         <div className="font-bold flex items-center gap-1.5 text-red-800">
          <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
           <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
          {t('import.migrationFailed')}
         </div>
         <p className="text-red-700 break-words">{legacyRestoreError}</p>
        </div>
       )}

       <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
        <Button
         variant="secondary"
         onClick={() => {
          if (!legacyRestoring) {
           setShowRestoreConfirm(false);
           setLegacyRestoreError('');
          }
         }}
         disabled={legacyRestoring}
        >
         {t('common.cancel')}
        </Button>
        <Button
         variant="primary"
         onClick={handleLegacyRestore}
         disabled={legacyRestoring}
         className="min-w-[150px]"
        >
         {legacyRestoring ? (
          <>
           <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
           </svg>
           {t('import.restoring')}
          </>
         ) : (
          t('import.confirmAndMigrate')
         )}
        </Button>
       </div>
      </div>
     </div>
    )}

    {/* Card 4: Migration Results Display */}
    {legacyResult && (
     <Card className="p-6 space-y-5 border-emerald-200 bg-emerald-50/20">
      <div className="flex items-center justify-between">
       <div className="flex items-center gap-3">
        <span className="p-2 bg-emerald-100 text-emerald-800 rounded-full">
         <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
         </svg>
        </span>
        <div>
         <h3 className="text-lg font-bold text-emerald-900">
          {t('import.migrationSuccess')}
         </h3>
         <p className="text-xs text-emerald-700">
          Migration & Smart Deduplication executed cleanly across {legacyResult.files_processed ?? legacyFiles.length} databases.
         </p>
        </div>
       </div>
       <span className="px-3 py-1 text-xs font-bold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
        Audit Logged
       </span>
      </div>

      {/* Telemetry Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
       <div className="p-3 bg-white rounded-lg border border-emerald-100 text-center shadow-sm">
        <span className="text-xs text-slate-500 block">{t('import.patientsCreated')}</span>
        <span className="text-xl font-bold text-slate-900">{legacyResult.patients_created.toLocaleString()}</span>
       </div>

       <div className="p-3 bg-emerald-50/90 rounded-lg border border-emerald-200 text-center shadow-sm">
        <span className="text-xs text-emerald-800 font-semibold block">{t('import.patientsMerged')}</span>
        <span className="text-xl font-extrabold text-emerald-700">{(legacyResult.patients_merged ?? 0).toLocaleString()}</span>
       </div>

       <div className="p-3 bg-white rounded-lg border border-emerald-100 text-center shadow-sm">
        <span className="text-xs text-slate-500 block">{t('import.visitsCreated')}</span>
        <span className="text-xl font-bold text-slate-900">{legacyResult.visits_created.toLocaleString()}</span>
       </div>

       <div className="p-3 bg-blue-50/90 rounded-lg border border-blue-200 text-center shadow-sm">
        <span className="text-xs text-blue-800 font-semibold block">{t('import.visitsDeduplicated')}</span>
        <span className="text-xl font-extrabold text-blue-700">{(legacyResult.visits_deduplicated ?? 0).toLocaleString()}</span>
       </div>

       <div className="p-3 bg-white rounded-lg border border-emerald-100 text-center shadow-sm">
        <span className="text-xs text-slate-500 block">{t('import.resultsCreated')}</span>
        <span className="text-xl font-bold text-emerald-600">{legacyResult.results_created.toLocaleString()}</span>
       </div>

       <div className="p-3 bg-purple-50/90 rounded-lg border border-purple-200 text-center shadow-sm">
        <span className="text-xs text-purple-800 font-semibold block">{t('import.resultsDeduplicated')}</span>
        <span className="text-xl font-extrabold text-purple-700">{(legacyResult.results_deduplicated ?? 0).toLocaleString()}</span>
       </div>

       <div className="p-3 bg-white rounded-lg border border-emerald-100 text-center shadow-sm">
        <span className="text-xs text-slate-500 block">{t('import.catalogCreated')}</span>
        <span className="text-xl font-bold text-slate-900">{legacyResult.test_definitions_created.toLocaleString()}</span>
       </div>

       <div className="p-3 bg-amber-50/90 rounded-lg border border-amber-200 text-center shadow-sm">
        <span className="text-xs text-amber-800 font-semibold block">{t('import.catalogReused')}</span>
        <span className="text-xl font-extrabold text-amber-700">{(legacyResult.test_definitions_reused ?? 0).toLocaleString()}</span>
       </div>

       <div className="p-3 bg-white rounded-lg border border-emerald-100 text-center shadow-sm">
        <span className="text-xs text-slate-500 block">{t('import.invoicesCreated')}</span>
        <span className="text-xl font-bold text-slate-900">{legacyResult.invoices_created.toLocaleString()}</span>
       </div>

       <div className="p-3 bg-teal-50/90 rounded-lg border border-teal-200 text-center shadow-sm">
        <span className="text-xs text-teal-800 font-semibold block">{t('import.invoicesDeduplicated')}</span>
        <span className="text-xl font-extrabold text-teal-700">{(legacyResult.invoices_deduplicated ?? 0).toLocaleString()}</span>
       </div>
      </div>

      {legacyResult.errors && legacyResult.errors.length > 0 && (
       <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 space-y-1">
        <div className="font-semibold">Notices / Warnings ({legacyResult.errors.length}):</div>
        <ul className="list-disc list-inside">
         {legacyResult.errors.slice(0, 5).map((err, i) => (
          <li key={i}>{err}</li>
         ))}
        </ul>
       </div>
      )}
     </Card>
    )}
   </div>
  )}

 </div>
 </Layout>
 );
};

export default Import;
