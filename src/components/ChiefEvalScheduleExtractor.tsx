'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  Download,
  AlertTriangle,
  AlertCircle,
  FileSpreadsheet,
  X,
  Copy,
  Check,
  ClipboardPaste,
  Trash2,
  HelpCircle,
  ShieldCheck,
  AlertOctagon,
  Building2,
  Eye,
  UploadCloud,
} from 'lucide-react';
import {
  isMissingOrPlaceholder,
  PortalCandidateExcelEntry,
  parsePortalCandidateExcel,
  matchPortalCandidatesWithMaster,
} from '@/lib/evalOpsParser';
import { CustomDropdown } from './CustomDropdown';
import { SegmentedToggle } from './SegmentedToggle';
import { FileDropzone } from './FileDropzone';
import {
  useSavedEvalSheets,
  AddGoogleSheetHeaderButton,
  SavedEvalSheetCompactCard,
  SavedEvalSheetModals,
} from './SavedEvalSheetControls';

interface ExtractedChiefRow {
  id: string;
  scheduleId: string;
  chiefEvaluatorEmail: string;
  chiefEvaluatorName: string;
  hasChiefDetails: boolean;
  studentEmail: string;
  studentName: string;
  courseCode: string;
  courseName: string;
  schoolCode: string;
  examDate: string;
  remarks?: string;
  isQuestionWiseEvaluation?: boolean;
  raw: Record<string, any>;
}

export const QUESTION_WISE_REASON = 'Question wise evaluation - check the raw data and then assign the evaluation';

export const ChiefEvalScheduleExtractor: React.FC = () => {
  // Google Sheet URL & State
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Master Sheet Loaded Data
  const [masterRows, setMasterRows] = useState<ExtractedChiefRow[]>([]);
  const [sheetName, setSheetName] = useState<string>('');
  const [isTotalDataSheet, setIsTotalDataSheet] = useState<boolean>(false);
  const [availableSheets, setAvailableSheets] = useState<string[]>([]);
  const [allAvailableScheduleIds, setAllAvailableScheduleIds] = useState<string[]>([]);
  const [availableSchools, setAvailableSchools] = useState<string[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // Schedule IDs Input
  const [scheduleIdsInput, setScheduleIdsInput] = useState<string>('');
  const [hasExtracted, setHasExtracted] = useState<boolean>(false);
  const [extractionSource, setExtractionSource] = useState<'MANUAL' | 'EXCEL'>('MANUAL');

  // Portal Candidate Excel Upload State (Card 03)
  const [portalExcelFile, setPortalExcelFile] = useState<File | null>(null);
  const [portalExcelSheetName, setPortalExcelSheetName] = useState<string>('');
  const [portalExcelEntries, setPortalExcelEntries] = useState<PortalCandidateExcelEntry[]>([]);
  const [portalExcelUniqueSchedules, setPortalExcelUniqueSchedules] = useState<string[]>([]);
  const [portalExcelError, setPortalExcelError] = useState<string | null>(null);
  const [showExcelPreview, setShowExcelPreview] = useState<boolean>(false);

  // Table Filters & Search
  const [tableSearch, setTableSearch] = useState<string>('');
  const [selectedSchoolFilter, setSelectedSchoolFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [copiedSuccess, setCopiedSuccess] = useState<boolean>(false);
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);

  const syncSheetRef = React.useRef<
    (overrideUrl?: string, targetSheetName?: string, isExplicitRefresh?: boolean, overrideSheetId?: string) => Promise<void>
  >(async () => {});
  const parsedTargetScheduleIdsRef = React.useRef<string[]>([]);
  const extractionSourceRef = React.useRef<'MANUAL' | 'EXCEL'>(extractionSource);
  const hasExtractedRef = React.useRef<boolean>(hasExtracted);
  const portalExcelEntriesRef = React.useRef<PortalCandidateExcelEntry[]>(portalExcelEntries);
  portalExcelEntriesRef.current = portalExcelEntries;

  const handleBeforeSheetSwitch = React.useCallback(() => {
    setMasterRows([]);
    setAvailableSheets([]);
    setAllAvailableScheduleIds([]);
    setAvailableSchools([]);
    hasExtractedRef.current = false;
    setHasExtracted(false);
    setSheetError(null);
  }, []);

  const sheetMgr = useSavedEvalSheets({
    onSync: (url, subsheetName, forceRefresh, sheetId) =>
      syncSheetRef.current(url, subsheetName, forceRefresh, sheetId),
    onBeforeSwitch: handleBeforeSheetSwitch,
  });
  const { sheetUrl, setSheetUrl } = sheetMgr;

  // Parse Schedule IDs from input (handles commas, spaces, newlines, semicolons)
  const parsedTargetScheduleIds = useMemo(() => {
    if (!scheduleIdsInput.trim()) return [];
    const tokens = scheduleIdsInput
      .split(/[\s,;]+/)
      .map((t) => t.trim().replace(/^['"]|['"]$/g, ''))
      .filter((t) => t.length > 0);
    return Array.from(new Set(tokens));
  }, [scheduleIdsInput]);
  parsedTargetScheduleIdsRef.current = parsedTargetScheduleIds;

  // Connect & Fetch Master Sheet ("Total Data" subsheet priority)
  const handleFetchSheet = async (
    overrideUrl?: string,
    targetSheetName?: string,
    isExplicitRefresh: boolean = false,
    overrideSheetId?: string
  ) => {
    const urlToFetch = (overrideUrl !== undefined ? overrideUrl : sheetUrl).trim();
    const subsheetToUse = (targetSheetName !== undefined ? targetSheetName : sheetMgr.targetSubsheet).trim();
    if (!urlToFetch) {
      setSheetError('Please enter a Google Sheet URL or Published Web link.');
      return;
    }

    setIsLoadingSheet(true);
    setSheetError(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const res = await fetch('/api/eval-fetch-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlToFetch,
          targetSheet: subsheetToUse || undefined,
          forceRefresh: isExplicitRefresh,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to fetch Google Sheet data.');
      }

      const resolvedSheetName = data.sheetName || subsheetToUse || 'Total Data';
      const syncTimestamp = new Date().toLocaleTimeString();

      setMasterRows(data.rows || []);
      setSheetName(resolvedSheetName);
      setIsTotalDataSheet(Boolean(data.isTotalDataSheet));
      setAvailableSheets(data.sheetNames || []);
      setAllAvailableScheduleIds(data.uniqueScheduleIds || []);
      setAvailableSchools(data.uniqueSchools || []);
      setLastSyncTime(syncTimestamp);

      sheetMgr.markSheetSynced(overrideSheetId, {
        url: urlToFetch,
        subsheetName: resolvedSheetName,
        lastSyncedAt: syncTimestamp,
        totalRows: (data.rows || []).length,
        availableIdsCount: (data.uniqueScheduleIds || []).length,
      });

      const hasManualIds = parsedTargetScheduleIdsRef.current.length > 0;
      const userChoseManual = extractionSourceRef.current === 'MANUAL' && hasExtractedRef.current;
      if ((data.rows || []).length > 0 && portalExcelEntriesRef.current.length > 0 && !hasManualIds && !userChoseManual) {
        extractionSourceRef.current = 'EXCEL';
        hasExtractedRef.current = true;
        setExtractionSource('EXCEL');
        setHasExtracted(true);
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isTimeout = err.name === 'AbortError';
      setSheetError(
        isTimeout
          ? 'Sync timed out. Google Sheets took too long to respond. Please check your link or try again.'
          : err.message || 'Failed to connect to Google Sheet.'
      );
    } finally {
      setIsLoadingSheet(false);
    }
  };
  syncSheetRef.current = handleFetchSheet;

  // Perform Manual Extraction Filtering
  const handleExtractEntries = () => {
    if (masterRows.length === 0) {
      setSheetError('Please connect and fetch the master Google Sheet first.');
      return;
    }
    if (parsedTargetScheduleIds.length === 0) {
      setSheetError('Please enter at least one Schedule ID to extract.');
      return;
    }
    setSheetError(null);
    extractionSourceRef.current = 'MANUAL';
    hasExtractedRef.current = true;
    setExtractionSource('MANUAL');
    setHasExtracted(true);
  };

  // Upload & Parse Portal Candidate Status Excel (e.g. Applicationstatus)
  const handlePortalExcelUpload = async (file: File) => {
    setPortalExcelError(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parsePortalCandidateExcel(buffer);
      if (parsed.entries.length === 0) {
        setPortalExcelFile(file);
        setPortalExcelSheetName(parsed.sheetName);
        portalExcelEntriesRef.current = [];
        setPortalExcelEntries([]);
        setPortalExcelUniqueSchedules([]);
        setPortalExcelError(
          'No valid candidate rows with both Schedule ID and Email were found in this file. Please check the column headers.'
        );
        return;
      }

      setPortalExcelFile(file);
      setPortalExcelSheetName(parsed.sheetName);
      portalExcelEntriesRef.current = parsed.entries;
      setPortalExcelEntries(parsed.entries);
      setPortalExcelUniqueSchedules(parsed.uniqueScheduleIds);
      setShowExcelPreview(false);

      if (masterRows.length > 0) {
        setSheetError(null);
        extractionSourceRef.current = 'EXCEL';
        hasExtractedRef.current = true;
        setExtractionSource('EXCEL');
        setHasExtracted(true);
      }
    } catch (err: any) {
      setPortalExcelError(err?.message || 'Failed to read the uploaded Excel file.');
    }
  };

  const handleClearPortalExcel = () => {
    setPortalExcelFile(null);
    setPortalExcelSheetName('');
    portalExcelEntriesRef.current = [];
    setPortalExcelEntries([]);
    setPortalExcelUniqueSchedules([]);
    setPortalExcelError(null);
    setShowExcelPreview(false);
    if (extractionSourceRef.current === 'EXCEL') {
      hasExtractedRef.current = false;
      extractionSourceRef.current = 'MANUAL';
      setHasExtracted(false);
      setExtractionSource('MANUAL');
    }
  };

  const handleExtractFromExcel = () => {
    if (masterRows.length === 0) {
      setSheetError('Please connect and fetch the master Google Sheet first.');
      return;
    }
    if (portalExcelEntries.length === 0) {
      setPortalExcelError('Please upload a valid portal Excel file containing Schedule IDs and candidate emails.');
      return;
    }
    setSheetError(null);
    setPortalExcelError(null);
    extractionSourceRef.current = 'EXCEL';
    hasExtractedRef.current = true;
    setExtractionSource('EXCEL');
    setHasExtracted(true);
  };

  // Matched records: either Manual Schedule IDs OR Portal Excel (Schedule ID + Candidate Email)
  const targetIdsSet = useMemo(
    () => new Set(parsedTargetScheduleIds.map((id) => id.toUpperCase())),
    [parsedTargetScheduleIds]
  );

  const excelMatchResult = useMemo(() => {
    if (!hasExtracted || extractionSource !== 'EXCEL' || portalExcelEntries.length === 0) {
      return { matchedRows: [] as ExtractedChiefRow[], unmatchedEntries: [] as PortalCandidateExcelEntry[] };
    }
    return matchPortalCandidatesWithMaster(portalExcelEntries, masterRows);
  }, [hasExtracted, extractionSource, portalExcelEntries, masterRows]);

  const matchedEntries = useMemo(() => {
    if (!hasExtracted) return [];
    if (extractionSource === 'EXCEL') {
      return excelMatchResult.matchedRows;
    }
    if (targetIdsSet.size === 0) return [];
    return masterRows.filter((r) => r.scheduleId && targetIdsSet.has(r.scheduleId.toUpperCase()));
  }, [hasExtracted, extractionSource, excelMatchResult, targetIdsSet, masterRows]);

  // Which requested Schedule IDs were actually found in the master sheet
  const foundScheduleIds = useMemo(() => {
    const found = new Set<string>();
    matchedEntries.forEach((r) => {
      if (r.scheduleId) found.add(r.scheduleId);
    });
    return Array.from(found);
  }, [matchedEntries]);

  // Which requested Schedule IDs are MISSING from the master sheet (Manual mode)
  const missingScheduleIds = useMemo(() => {
    if (extractionSource !== 'MANUAL') return [];
    const foundUpper = new Set(foundScheduleIds.map((id) => id.toUpperCase()));
    return parsedTargetScheduleIds.filter((id) => !foundUpper.has(id.toUpperCase()));
  }, [extractionSource, parsedTargetScheduleIds, foundScheduleIds]);

  // Set of all Schedule IDs flagged as Question-Wise Evaluation in master sheet
  const questionWiseScheduleIdsSet = useMemo(() => {
    const set = new Set<string>();
    masterRows.forEach((r) => {
      if (r.scheduleId) {
        const rem = (r.remarks || '').toLowerCase();
        if (
          r.isQuestionWiseEvaluation ||
          rem.includes('question') ||
          rem.includes('qwe')
        ) {
          set.add(r.scheduleId.toUpperCase());
        }
      }
    });
    return set;
  }, [masterRows]);

  // Helper to determine if an extracted row requires question-wise evaluation assignment
  const isRowQuestionWise = (r: ExtractedChiefRow): boolean => {
    if (r.isQuestionWiseEvaluation) return true;
    const rem = (r.remarks || '').toLowerCase();
    if (rem.includes('question') || rem.includes('qwe')) return true;
    if (r.scheduleId && questionWiseScheduleIdsSet.has(r.scheduleId.toUpperCase())) {
      const hasEmail = Boolean(r.chiefEvaluatorEmail && !isMissingOrPlaceholder(r.chiefEvaluatorEmail));
      if (!hasEmail) return true;
    }
    return false;
  };

  // Schedule IDs among matched entries that have question-wise evaluation
  const questionWiseMatchedScheduleIds = useMemo(() => {
    const ids = new Set<string>();
    matchedEntries.forEach((r) => {
      if (r.scheduleId && isRowQuestionWise(r)) {
        ids.add(r.scheduleId);
      }
    });
    return Array.from(ids).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [matchedEntries, questionWiseScheduleIdsSet]);

  // Chief Evaluator metrics for matched entries
  const chiefMetrics = useMemo(() => {
    let withChief = 0;
    let withoutChief = 0;
    const uniqueChiefs = new Set<string>();

    matchedEntries.forEach((r) => {
      if (r.chiefEvaluatorEmail && !isMissingOrPlaceholder(r.chiefEvaluatorEmail)) {
        withChief++;
        uniqueChiefs.add(r.chiefEvaluatorEmail.trim());
      } else {
        withoutChief++;
      }
    });

    const scheduleIdChiefCount = new Map<string, number>();
    matchedEntries.forEach((r) => {
      const sId = r.scheduleId;
      const hasEmail = Boolean(r.chiefEvaluatorEmail && !isMissingOrPlaceholder(r.chiefEvaluatorEmail));
      scheduleIdChiefCount.set(sId, (scheduleIdChiefCount.get(sId) || 0) + (hasEmail ? 1 : 0));
    });

    const scheduleIdsWithZeroChief: string[] = [];
    scheduleIdChiefCount.forEach((chiefCount, sId) => {
      if (chiefCount === 0) {
        scheduleIdsWithZeroChief.push(sId);
      }
    });

    return {
      withChief,
      withoutChief,
      uniqueChiefsCount: uniqueChiefs.size,
      hasAnyChief: withChief > 0,
      scheduleIdsWithZeroChief,
    };
  }, [matchedEntries]);

  // Filtered entries for Chief Evaluator table
  const displayedEntries = useMemo(() => {
    let list = matchedEntries;

    if (selectedSchoolFilter !== 'ALL') {
      list = list.filter((r) => (r.schoolCode || '').toUpperCase() === selectedSchoolFilter.toUpperCase());
    }

    if (statusFilter === 'ASSIGNED') {
      list = list.filter((r) => Boolean(r.chiefEvaluatorEmail && !isMissingOrPlaceholder(r.chiefEvaluatorEmail)));
    } else if (statusFilter === 'UNASSIGNED') {
      list = list.filter((r) => !r.chiefEvaluatorEmail || isMissingOrPlaceholder(r.chiefEvaluatorEmail));
    }

    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.scheduleId.toLowerCase().includes(q) ||
          r.chiefEvaluatorEmail.toLowerCase().includes(q) ||
          r.studentEmail.toLowerCase().includes(q) ||
          r.studentName.toLowerCase().includes(q) ||
          r.courseCode.toLowerCase().includes(q) ||
          r.courseName.toLowerCase().includes(q) ||
          r.schoolCode.toLowerCase().includes(q) ||
          r.examDate.toLowerCase().includes(q)
      );
    }

    return list;
  }, [matchedEntries, selectedSchoolFilter, statusFilter, tableSearch]);

  // Format comma separated neatly
  const handleCleanFormatInput = () => {
    if (parsedTargetScheduleIds.length === 0) return;
    setScheduleIdsInput(parsedTargetScheduleIds.join(', '));
  };

  // Paste from Clipboard
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setScheduleIdsInput((prev) => (prev ? `${prev}, ${text}` : text));
      }
    } catch {
      // ignore
    }
  };

  // Load sample Schedule IDs from master sheet
  const handleLoadSampleIds = () => {
    if (allAvailableScheduleIds.length === 0) return;
    const samples = allAvailableScheduleIds.slice(0, 5);
    setScheduleIdsInput(samples.join(', '));
  };

  // Export Strictly 3 Columns: Schedule ID, Chief Evaluator Email ID, Student Details
  const handleExportFilteredExcel = () => {
    if (displayedEntries.length === 0) return;

    const excelRows = displayedEntries.map((item) => {
      let chiefEmail = '';
      if (item.chiefEvaluatorEmail && !isMissingOrPlaceholder(item.chiefEvaluatorEmail)) {
        chiefEmail = item.chiefEvaluatorEmail;
      } else if (isRowQuestionWise(item)) {
        chiefEmail = QUESTION_WISE_REASON;
      } else {
        chiefEmail = 'Details Missing';
      }

      return {
        'Schedule ID': item.scheduleId,
        'Chief Evaluator Email ID': chiefEmail,
        'Student Details': item.studentEmail || item.studentName,
      };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelRows, {
      header: ['Schedule ID', 'Chief Evaluator Email ID', 'Student Details'],
    });

    ws['!cols'] = [
      { wch: 18 }, // Col A: Schedule ID
      { wch: 72 }, // Col B: Chief Evaluator Email ID (wide enough for question-wise instruction)
      { wch: 34 }, // Col C: Student Details
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'Chief Evaluation Assignment');
    XLSX.writeFile(wb, 'Chief Evaluation assignment.xlsx');
  };

  // Copy Strictly 3 Columns to clipboard
  const handleCopyTable = () => {
    if (displayedEntries.length === 0) return;
    const header = ['Schedule ID', 'Chief Evaluator Email ID', 'Student Details'].join('\t');
    const lines = displayedEntries.map((r) => {
      let chiefEmail = '';
      if (r.chiefEvaluatorEmail && !isMissingOrPlaceholder(r.chiefEvaluatorEmail)) {
        chiefEmail = r.chiefEvaluatorEmail;
      } else if (isRowQuestionWise(r)) {
        chiefEmail = QUESTION_WISE_REASON;
      } else {
        chiefEmail = 'Details Missing';
      }
      return [r.scheduleId, chiefEmail, r.studentEmail || r.studentName].join('\t');
    });
    navigator.clipboard.writeText([header, ...lines].join('\n'));
    setCopiedSuccess(true);
    setTimeout(() => setCopiedSuccess(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans text-zinc-200">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-5 border-b border-[#27272a] gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-400 text-black flex items-center justify-center font-bold shadow-md">
              <ShieldCheck className="w-5 h-5 text-black" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Chief Evaluator Extractor
            </h1>
            <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 font-semibold">
              Chief Evaluator Details Only
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Dedicated sector to pull exclusively <strong className="text-white">Chief Evaluator Email IDs</strong> for specified Schedule IDs from the published <strong className="text-white">"Total Data"</strong> subsheet.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <AddGoogleSheetHeaderButton
            count={sheetMgr.savedSheets.length}
            onClick={() => sheetMgr.handleOpenAddModal()}
          />

          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#09090b] border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white text-xs transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>How to Publish</span>
          </button>

          {lastSyncTime && (
            <div className="text-right font-mono text-[11px] text-zinc-400 hidden sm:block">
              <span>Synced at: </span>
              <strong className="text-white">{lastSyncTime}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {sheetError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start space-x-3 text-xs animate-in fade-in duration-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold block text-rose-200">Notice</span>
            <span>{sheetError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSheetError(null)}
            className="text-rose-400 hover:text-rose-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Dual Column Layout: Card 02 (Schedule IDs) & Card 01 (Google Sheet with "Total Data") */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* CARD 02: TARGET SCHEDULE IDS */}
        <div className="lg:col-span-8 p-5 sm:p-6 rounded-2xl bg-[#09090b] border border-[#27272a] shadow-2xl flex flex-col justify-between space-y-4 order-1">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#222222] gap-2">
              <div className="flex items-center space-x-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-400 text-black flex items-center justify-center text-xs font-mono font-bold shadow-md">
                  02
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                      Target Schedule IDs
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-semibold border border-amber-400/30">
                      Chief Evaluator Extraction
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">
                    Enter Schedule IDs to pull matching Chief Evaluator email assignments
                  </span>
                </div>
              </div>

              {/* Quick Helper Actions */}
              <div className="flex items-center space-x-1.5 shrink-0">
                {allAvailableScheduleIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadSampleIds}
                    className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white transition-colors"
                    title="Fill with 5 sample Schedule IDs"
                  >
                    Sample IDs
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center space-x-1 text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white transition-colors"
                  title="Paste from Clipboard"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Paste</span>
                </button>

                {parsedTargetScheduleIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCleanFormatInput}
                    className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white transition-colors"
                    title="Reformat cleanly as comma-separated"
                  >
                    Format
                  </button>
                )}

                {scheduleIdsInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleIdsInput('');
                      setHasExtracted(false);
                    }}
                    className="text-zinc-500 hover:text-rose-400 p-1.5 rounded transition-colors"
                    title="Clear input"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Textarea for Schedule IDs */}
            <div className="mt-3.5">
              <textarea
                rows={6}
                value={scheduleIdsInput}
                onChange={(e) => setScheduleIdsInput(e.target.value)}
                placeholder="e.g. 6251, 6252, 6289, 7102, 7103, 8041... (Comma, space, or newline separated)"
                className="w-full bg-[#000000] border border-[#27272a] focus:border-amber-400 focus:outline-none rounded-xl p-4 text-xs text-white placeholder-zinc-500 font-mono transition-colors resize-y leading-relaxed"
              />
            </div>
          </div>

          {/* Input Bar Summary & Primary Extract Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#1a1a1a]">
            <div className="flex items-center space-x-2 text-xs font-mono text-zinc-400">
              <span>Detected:</span>
              <span className="font-bold text-white bg-zinc-800 px-2 py-0.5 rounded border border-zinc-700">
                {parsedTargetScheduleIds.length} Schedule IDs
              </span>
              {parsedTargetScheduleIds.length > 0 && (
                <span className="text-[11px] text-zinc-500 truncate max-w-xs hidden sm:inline">
                  ({parsedTargetScheduleIds.slice(0, 5).join(', ')}
                  {parsedTargetScheduleIds.length > 5 ? ` +${parsedTargetScheduleIds.length - 5} more` : ''})
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleExtractEntries}
              disabled={parsedTargetScheduleIds.length === 0 || masterRows.length === 0}
              className="inline-flex items-center justify-center space-x-2 px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition-colors shadow-lg disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <Search className="w-4 h-4 text-black" />
              <span>Extract Chief Evaluator Details</span>
            </button>
          </div>
        </div>

        {/* CARD 01: SOURCE GOOGLE SHEET (With Saved Named Sheets Manager) */}
        <SavedEvalSheetCompactCard
          savedSheets={sheetMgr.savedSheets}
          selectedSheetId={sheetMgr.selectedSheetId}
          sheetUrl={sheetUrl}
          onChangeUrl={setSheetUrl}
          targetSubsheet={sheetMgr.targetSubsheet}
          availableSheets={availableSheets}
          sheetName={sheetName}
          isTotalDataSheet={isTotalDataSheet}
          isLoadingSheet={isLoadingSheet}
          totalRows={masterRows.length}
          availableIdsCount={allAvailableScheduleIds.length}
          availableSchools={availableSchools}
          accentFocusClass="focus:border-amber-400"
          onSelectSheet={sheetMgr.handleSelectSheet}
          onOpenAddModal={() => sheetMgr.handleOpenAddModal()}
          onOpenEditModal={sheetMgr.handleOpenEditModal}
          onDeleteSheet={sheetMgr.handleDeleteSheet}
          onChangeSubsheet={(sn) => {
            sheetMgr.setTargetSubsheet(sn);
            handleFetchSheet(sheetUrl, sn, true);
          }}
          onFetchSheet={() => handleFetchSheet(undefined, undefined, true)}
          onShowHelp={() => setShowHelpModal(true)}
        />
      </div>

      {/* CARD 03: PORTAL EXCEL CANDIDATE MATCHER (Placed in available full-width space) */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#09090b] border border-[#27272a] shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#222222] gap-2">
          <div className="flex items-center space-x-2.5">
            <div className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center text-xs font-mono font-bold">
              03
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  Portal Excel Candidate Matcher
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 font-semibold border border-amber-400/30">
                  Match Excel Candidates in Total Data
                </span>
                {hasExtracted && extractionSource === 'EXCEL' && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                    Active Result Source
                  </span>
                )}
              </div>
              <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">
                Upload portal Excel (e.g. Applicationstatus) containing Schedule Id &amp; candidate Email IDs to extract Chief Evaluator details only for those candidates.
              </span>
            </div>
          </div>

          {portalExcelEntries.length > 0 && (
            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowExcelPreview((p) => !p)}
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white text-[11px] font-mono transition-colors"
              >
                <Eye className="w-3 h-3" />
                <span>{showExcelPreview ? 'Hide Excel Preview' : 'Preview Uploaded'}</span>
              </button>
              <button
                type="button"
                onClick={handleClearPortalExcel}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border border-[#27272a] hover:bg-rose-500/10 hover:border-rose-500/30 text-zinc-400 hover:text-rose-300 text-[11px] font-mono transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-7">
            <FileDropzone
              title="Drop portal candidate Excel here (Applicationstatus)"
              subtitle="Reads Schedule Id & candidate Email IDs • Supports .xlsx, .xls, .csv"
              selectedFile={portalExcelFile}
              onFileSelect={handlePortalExcelUpload}
              onClearFile={handleClearPortalExcel}
              icon={<UploadCloud className="w-5 h-5 text-amber-300" />}
              statusBadge={
                portalExcelEntries.length > 0 ? (
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                    Sheet: {portalExcelSheetName} • {portalExcelEntries.length} Candidates across {portalExcelUniqueSchedules.length} Schedule IDs
                  </span>
                ) : null
              }
            />
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between space-y-3 p-4 rounded-xl bg-[#050505] border border-[#222222] h-full">
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-zinc-400">Parsed Candidates:</span>
                <strong className="text-white">{portalExcelEntries.length}</strong>
              </div>
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-zinc-400">Unique Schedule IDs:</span>
                <strong className="text-amber-300">{portalExcelUniqueSchedules.length}</strong>
              </div>
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-zinc-400">Google Sheet Total Data:</span>
                <strong className={masterRows.length > 0 ? 'text-emerald-400' : 'text-zinc-500'}>
                  {masterRows.length > 0 ? `${masterRows.length.toLocaleString()} rows ready` : 'Not Connected'}
                </strong>
              </div>
              {portalExcelUniqueSchedules.length > 0 && (
                <div className="pt-1 border-t border-[#1a1a1a] flex flex-wrap gap-1">
                  {portalExcelUniqueSchedules.slice(0, 8).map((sid) => (
                    <span
                      key={sid}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700"
                    >
                      {sid}
                    </span>
                  ))}
                  {portalExcelUniqueSchedules.length > 8 && (
                    <span className="text-[10px] font-mono text-zinc-500 px-1 py-0.5">
                      +{portalExcelUniqueSchedules.length - 8} more
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleExtractFromExcel}
              disabled={portalExcelEntries.length === 0 || masterRows.length === 0}
              className="w-full inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition-colors shadow-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-4 h-4 text-black" />
              <span>Match Excel Candidates in Total Data</span>
            </button>
          </div>
        </div>

        {portalExcelError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{portalExcelError}</span>
          </div>
        )}

        {showExcelPreview && portalExcelEntries.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-[#27272a] bg-[#050505] max-h-56">
            <table className="w-full text-left text-[11px] font-mono">
              <thead className="bg-[#121214] text-zinc-400 border-b border-[#27272a] sticky top-0">
                <tr>
                  <th className="py-2 px-3">Row</th>
                  <th className="py-2 px-3">Schedule ID</th>
                  <th className="py-2 px-3">Candidate Email</th>
                  <th className="py-2 px-3">Application Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222222] text-zinc-300">
                {portalExcelEntries.slice(0, 15).map((e, idx) => (
                  <tr key={`${e.scheduleId}_${e.candidateEmail}_${idx}`}>
                    <td className="py-1.5 px-3 text-zinc-500">{e.rowIndex}</td>
                    <td className="py-1.5 px-3 text-white font-bold">{e.scheduleId}</td>
                    <td className="py-1.5 px-3 text-zinc-200">{e.candidateEmail}</td>
                    <td className="py-1.5 px-3 text-zinc-400">{e.applicationStatus || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CHIEF EVALUATOR EXTRACTION RESULTS */}
      {hasExtracted && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* KPI Cards */}
          <div className={`grid grid-cols-2 ${questionWiseMatchedScheduleIds.length > 0 ? 'md:grid-cols-5' : 'md:grid-cols-4'} gap-3.5`}>
            <div className="p-4 rounded-2xl bg-[#09090b] border border-[#27272a]">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 block">
                {extractionSource === 'EXCEL' ? 'Excel Candidates' : 'Target IDs Requested'}
              </span>
              <span className="text-xl font-bold font-mono text-white block mt-1">
                {extractionSource === 'EXCEL' ? (
                  <>
                    {matchedEntries.length}{' '}
                    <span className="text-xs text-zinc-500 font-normal">/ {portalExcelEntries.length}</span>
                  </>
                ) : (
                  parsedTargetScheduleIds.length
                )}
              </span>
              <span className="text-[10px] text-zinc-500 font-mono block mt-0.5">
                {extractionSource === 'EXCEL'
                  ? `Matched across ${foundScheduleIds.length} schedule(s)`
                  : 'Unique schedule IDs'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#09090b] border border-emerald-500/20 bg-emerald-500/5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 block">
                Chief Evaluators Assigned
              </span>
              <span className="text-xl font-bold font-mono text-emerald-300 block mt-1">
                {chiefMetrics.withChief}{' '}
                <span className="text-xs text-zinc-500 font-normal">/ {matchedEntries.length} rows</span>
              </span>
              <span className="text-[10px] text-emerald-400/70 font-mono block mt-0.5">Email ID found</span>
            </div>

            {questionWiseMatchedScheduleIds.length > 0 && (
              <div className="p-4 rounded-2xl bg-[#09090b] border border-indigo-500/40 bg-indigo-500/5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-400 block">
                  Question-Wise Evals
                </span>
                <span className="text-xl font-bold font-mono text-indigo-300 block mt-1">
                  {questionWiseMatchedScheduleIds.length}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">Check raw data & assign</span>
              </div>
            )}

            <div
              className={`p-4 rounded-2xl bg-[#09090b] border ${
                chiefMetrics.withoutChief > 0 ? 'border-amber-500/40 bg-amber-500/5' : 'border-[#27272a]'
              }`}
            >
              <span
                className={`text-[10px] font-mono uppercase tracking-wider block ${
                  chiefMetrics.withoutChief > 0 ? 'text-amber-400' : 'text-zinc-500'
                }`}
              >
                No Details Available
              </span>
              <span
                className={`text-xl font-bold font-mono block mt-1 ${
                  chiefMetrics.withoutChief > 0 ? 'text-amber-300' : 'text-zinc-400'
                }`}
              >
                {chiefMetrics.withoutChief}
              </span>
              <span className="text-[10px] text-zinc-500 font-mono block mt-0.5">Rows missing chief email</span>
            </div>

            <div className="p-4 rounded-2xl bg-[#09090b] border border-white/20">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">
                Unique Chief Evaluators
              </span>
              <span className="text-xl font-bold font-mono text-white block mt-1">
                {chiefMetrics.uniqueChiefsCount}
              </span>
              <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">Distinct evaluators</span>
            </div>
          </div>

          {/* Unmatched Excel Candidates Warning Box (Excel Mode) */}
          {extractionSource === 'EXCEL' && excelMatchResult.unmatchedEntries.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1.5">
              <div className="flex items-center space-x-2 text-amber-300 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {excelMatchResult.unmatchedEntries.length} Excel Candidate(s) Not Found in Connected &quot;Total Data&quot;:
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 max-h-28 overflow-y-auto">
                {excelMatchResult.unmatchedEntries.map((u, i) => (
                  <span
                    key={`${u.scheduleId}_${u.candidateEmail}_${i}`}
                    className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-amber-200"
                  >
                    {u.scheduleId} • {u.candidateEmail}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Missing IDs Warning Box (Manual Mode) */}
          {missingScheduleIds.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1.5">
              <div className="flex items-center space-x-2 text-amber-300 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{missingScheduleIds.length} Requested Schedule ID(s) Not Found in "Total Data":</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {missingScheduleIds.map((id) => (
                  <span
                    key={id}
                    className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-amber-200"
                  >
                    {id}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Question-Wise Evaluation Notice Banner */}
          {questionWiseMatchedScheduleIds.length > 0 && (
            <div className="p-4 sm:p-5 rounded-2xl bg-indigo-950/20 border border-indigo-500/40 text-xs space-y-3 shadow-xl">
              <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center space-x-2.5 text-indigo-300 font-bold">
                  <div className="w-6 h-6 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-3.5 h-3.5 text-indigo-400" />
                  </div>
                  <span className="text-sm font-sans tracking-tight">
                    Question-Wise Evaluation Detected ({questionWiseMatchedScheduleIds.length} Schedule {questionWiseMatchedScheduleIds.length === 1 ? 'ID' : 'IDs'})
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                  Action Required: Check Raw Data
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                These Schedule IDs have <strong>question-wise evaluations</strong>. Check the raw data and then assign the evaluation. In the downloaded Excel and copied tables, these entries are automatically populated with this instruction instead of empty fields.
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-indigo-500/20">
                <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-400/80 mr-1">
                  Affected Schedule IDs:
                </span>
                {questionWiseMatchedScheduleIds.map((id) => (
                  <span
                    key={id}
                    className="font-mono text-[11px] px-2.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-semibold"
                  >
                    {id}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Alert Banner when NO Chief Evaluator Details Are Available across all entries */}
          {!chiefMetrics.hasAnyChief && matchedEntries.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start space-x-3">
              <AlertOctagon className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
              <div>
                <h5 className="font-bold text-amber-300 text-xs uppercase tracking-wider font-mono">
                  No Chief Evaluator Details Available
                </h5>
                <p className="mt-1 text-amber-200/90 leading-relaxed font-sans">
                  No chief evaluator details were found in the <strong className="text-white">"Total Data"</strong> subsheet for the requested Schedule IDs.
                  Verify that the Chief Evaluator columns exist and are filled in your Google Sheet.
                </p>
              </div>
            </div>
          )}

          {/* Specific Schedule IDs with Zero Chief Evaluator */}
          {chiefMetrics.hasAnyChief && chiefMetrics.scheduleIdsWithZeroChief.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-center space-x-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                No chief evaluator details available for Schedule ID(s):{' '}
                <strong className="font-mono text-white">
                  {chiefMetrics.scheduleIdsWithZeroChief.join(', ')}
                </strong>
              </span>
            </div>
          )}

          {/* Table Card (Strictly 3 Columns: Schedule ID, Chief Evaluator Email ID, Student Details) */}
          <div className="bg-[#09090b] rounded-2xl border border-[#27272a] overflow-hidden shadow-2xl space-y-3">
            <div className="p-4 border-b border-[#27272a] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center space-x-2">
                  <span>Extracted Chief Evaluator Records</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-normal">
                    ({displayedEntries.length.toLocaleString()})
                  </span>
                </h4>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    extractionSource === 'EXCEL'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                  }`}
                >
                  {extractionSource === 'EXCEL'
                    ? `Portal Excel: ${portalExcelFile?.name || 'Uploaded'}`
                    : 'Manual Schedule IDs'}
                </span>
              </div>

              {/* Filters & Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Status Segmented Toggle */}
                <SegmentedToggle
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val)}
                  options={[
                    { value: 'ALL', label: 'All', count: matchedEntries.length },
                    { value: 'ASSIGNED', label: 'Assigned', count: chiefMetrics.withChief, tone: 'emerald' },
                    { value: 'UNASSIGNED', label: 'Missing', count: chiefMetrics.withoutChief, tone: 'amber' },
                  ]}
                />

                {/* School Filter Dropdown */}
                {availableSchools.length > 1 && (
                  <CustomDropdown
                    size="sm"
                    menuAlign="right"
                    value={selectedSchoolFilter}
                    onChange={setSelectedSchoolFilter}
                    icon={Building2}
                    placeholder="All Schools"
                    minMenuWidth="min-w-[200px]"
                    options={[
                      { value: 'ALL', label: `All Schools (${availableSchools.length})` },
                      ...availableSchools.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                )}

                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search chief records..."
                    className="bg-[#000000] border border-[#27272a] focus:border-amber-400 focus:outline-none rounded-lg pl-8 pr-7 py-1.5 text-xs text-white placeholder-zinc-500 font-mono w-44"
                  />
                  {tableSearch && (
                    <button
                      type="button"
                      onClick={() => setTableSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Copy */}
                <button
                  type="button"
                  onClick={handleCopyTable}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#27272a] hover:bg-[#121214] text-zinc-300 hover:text-white text-xs font-mono transition-colors"
                  title="Copy 3 columns to clipboard"
                >
                  {copiedSuccess ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedSuccess ? 'Copied!' : 'Copy'}</span>
                </button>

                {/* Export Excel */}
                <button
                  type="button"
                  onClick={handleExportFilteredExcel}
                  disabled={displayedEntries.length === 0}
                  className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs transition-colors shadow-sm shrink-0"
                  title="Download 'Chief Evaluation assignment.xlsx' (Schedule ID, Chief Evaluator Email ID, Student Details)"
                >
                  <Download className="w-3.5 h-3.5 text-black" />
                  <span>Download Excel ({displayedEntries.length})</span>
                </button>
              </div>
            </div>

            {/* Table (Strictly 3 Columns) */}
            <div className="overflow-x-auto max-h-[550px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#000000] text-zinc-400 font-semibold uppercase tracking-wider text-[10px] border-b border-[#27272a] sticky top-0 z-10">
                  <tr>
                    <th className="py-3 px-4">SCHEDULE ID</th>
                    <th className="py-3 px-4">CHIEF EVALUATOR EMAIL ID</th>
                    <th className="py-3 px-4">STUDENT DETAILS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272a] font-mono text-zinc-300">
                  {displayedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-12 text-center text-zinc-500 text-xs">
                        {statusFilter === 'UNASSIGNED'
                          ? 'All rows have Chief Evaluators assigned.'
                          : 'No details are available for these Schedule IDs.'}
                      </td>
                    </tr>
                  ) : (
                    displayedEntries.map((item) => {
                      const hasEmail = Boolean(
                        item.chiefEvaluatorEmail && !isMissingOrPlaceholder(item.chiefEvaluatorEmail)
                      );

                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-[#121214] transition-colors ${
                            !hasEmail ? 'bg-amber-500/[0.02]' : ''
                          }`}
                        >
                          {/* Column A: Schedule ID */}
                          <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                            <span className="text-white bg-zinc-800 px-2.5 py-0.5 rounded border border-zinc-700">
                              {item.scheduleId}
                            </span>
                          </td>

                          {/* Column B: Chief Evaluator Email ID */}
                          <td className="py-3 px-4">
                            {hasEmail ? (
                              <div className="flex items-center space-x-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                                <span className="text-amber-200 font-sans font-medium text-xs">
                                  {item.chiefEvaluatorEmail}
                                </span>
                              </div>
                            ) : isRowQuestionWise(item) ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center space-x-1.5 text-indigo-300 text-[11px] font-sans font-semibold px-2.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30">
                                  <AlertCircle className="w-3 h-3 text-indigo-400 shrink-0" />
                                  <span>Question-wise evaluation</span>
                                </span>
                                <span className="block text-[10px] text-zinc-400 font-mono">
                                  Check raw data and assign evaluation
                                </span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-sans font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                                <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>Details Missing</span>
                              </span>
                            )}
                          </td>

                          {/* Column C: Student Details */}
                          <td className="py-3 px-4 font-sans font-medium text-white whitespace-nowrap">
                            {item.studentEmail}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Help Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-[#09090b] border border-[#27272a] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-[#222222]">
              <div className="flex items-center space-x-2.5">
                <FileSpreadsheet className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold text-white">How to Publish Master Google Sheet</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p>
                To pull Chief Evaluator details:
              </p>
              <ol className="list-decimal pl-5 space-y-2 text-zinc-300">
                <li>
                  Ensure your Google Sheet contains a subsheet named <strong className="text-white">"Total Data"</strong>.
                </li>
                <li>
                  Ensure the subsheet contains:
                  <ul className="list-disc pl-5 mt-1 space-y-0.5 text-zinc-400">
                    <li><strong className="text-zinc-200">Schedule ID</strong></li>
                    <li><strong className="text-amber-300">Chief Evaluator Email ID</strong> (or Chief Evaluator)</li>
                    <li><strong className="text-zinc-200">Student Details / Roll No</strong></li>
                  </ul>
                </li>
                <li>
                  Click <strong className="text-white">File &gt; Share &gt; Publish to web</strong> (or set share to <em className="text-zinc-400">"Anyone with the link can view"</em>).
                </li>
                <li>
                  Paste the link into the Source Google Sheet input and click <strong className="text-white">Connect Sheet</strong>.
                </li>
              </ol>
            </div>

            <div className="pt-2 flex justify-end border-t border-[#222222]">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black font-semibold text-xs transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add & Edit Saved Google Sheet Modals */}
      <SavedEvalSheetModals
        showAddModal={sheetMgr.showAddModal}
        onCloseAddModal={() => sheetMgr.setShowAddModal(false)}
        newSheetName={sheetMgr.newSheetName}
        onChangeNewSheetName={sheetMgr.setNewSheetName}
        newSheetUrl={sheetMgr.newSheetUrl}
        onChangeNewSheetUrl={sheetMgr.setNewSheetUrl}
        newSubsheetName={sheetMgr.newSubsheetName}
        onChangeNewSubsheetName={sheetMgr.setNewSubsheetName}
        addModalError={sheetMgr.addModalError}
        onAddNewSheet={sheetMgr.handleAddNewSheet}
        showEditModal={sheetMgr.showEditModal}
        onCloseEditModal={() => sheetMgr.setShowEditModal(false)}
        editSheetName={sheetMgr.editSheetName}
        onChangeEditSheetName={sheetMgr.setEditSheetName}
        editSheetUrl={sheetMgr.editSheetUrl}
        onChangeEditSheetUrl={sheetMgr.setEditSheetUrl}
        editSubsheetName={sheetMgr.editSubsheetName}
        onChangeEditSubsheetName={sheetMgr.setEditSubsheetName}
        editModalError={sheetMgr.editModalError}
        onSaveEditedSheet={sheetMgr.handleSaveEditedSheet}
      />
    </div>
  );
};

