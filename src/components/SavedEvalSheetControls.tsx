'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Layers,
  Link2,
  X,
  HelpCircle,
} from 'lucide-react';
import { CustomDropdown } from './CustomDropdown';
import {
  SavedEvalSheet,
  DEFAULT_EVAL_SUBSHEET,
  EVAL_SHEETS_UPDATED_EVENT,
  loadSavedEvalSheetsState,
  persistSavedEvalSheets,
  persistActiveEvalSheetId,
} from '@/lib/savedEvalSheets';

export interface UseSavedEvalSheetsOptions {
  onSync: (
    url: string,
    subsheetName?: string,
    forceRefresh?: boolean,
    sheetId?: string
  ) => void | Promise<void>;
  onBeforeSwitch?: () => void;
  autoSyncOnMount?: boolean;
}

/**
 * Hook managing named Evaluation Ops Google Sheets, modal state, and localStorage sync
 * so Schedule ID Extractor, Chief Evaluator Extractor, and School-wise Dashboard share one saved list.
 */
export function useSavedEvalSheets({
  onSync,
  onBeforeSwitch,
  autoSyncOnMount = false,
}: UseSavedEvalSheetsOptions) {
  const [savedSheets, setSavedSheets] = useState<SavedEvalSheet[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string>('');
  const [sheetUrl, setSheetUrl] = useState<string>('');
  const [targetSubsheet, setTargetSubsheet] = useState<string>(DEFAULT_EVAL_SUBSHEET);

  // Add Modal State
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newSheetName, setNewSheetName] = useState<string>('');
  const [newSheetUrl, setNewSheetUrl] = useState<string>('');
  const [newSubsheetName, setNewSubsheetName] = useState<string>(DEFAULT_EVAL_SUBSHEET);
  const [addModalError, setAddModalError] = useState<string | null>(null);

  // Edit Modal State
  const [showEditModal, setShowEditModal] = useState<boolean>(false);
  const [editSheetName, setEditSheetName] = useState<string>('');
  const [editSheetUrl, setEditSheetUrl] = useState<string>('');
  const [editSubsheetName, setEditSubsheetName] = useState<string>(DEFAULT_EVAL_SUBSHEET);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const hasAutoSyncedRef = useRef(false);

  // Initial load & cross-tab / cross-view sync listener
  useEffect(() => {
    const syncFromStorage = () => {
      const { sheets, activeId } = loadSavedEvalSheetsState();
      setSavedSheets(sheets);
      setSelectedSheetId(activeId);
      const active = sheets.find((s) => s.id === activeId) || sheets[0];
      if (active) {
        setSheetUrl(active.url);
        setTargetSubsheet(active.subsheetName || DEFAULT_EVAL_SUBSHEET);
      }
      return { sheets, active };
    };

    const { active } = syncFromStorage();

    if (autoSyncOnMount && !hasAutoSyncedRef.current && active?.url) {
      hasAutoSyncedRef.current = true;
      onSyncRef.current(active.url, active.subsheetName || DEFAULT_EVAL_SUBSHEET, false, active.id);
    }

    const handleExternalUpdate = () => {
      syncFromStorage();
    };
    window.addEventListener(EVAL_SHEETS_UPDATED_EVENT, handleExternalUpdate);
    return () => window.removeEventListener(EVAL_SHEETS_UPDATED_EVENT, handleExternalUpdate);
  }, [autoSyncOnMount]);

  const persistList = useCallback(
    (
      updater: SavedEvalSheet[] | ((prev: SavedEvalSheet[]) => SavedEvalSheet[]),
      activeIdOverride?: string
    ) => {
      setSavedSheets((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        persistSavedEvalSheets(next, activeIdOverride || selectedSheetId);
        return next;
      });
    },
    [selectedSheetId]
  );

  const handleSelectSheet = useCallback(
    (sheetId: string) => {
      const found = savedSheets.find((s) => s.id === sheetId);
      if (!found) return;

      setSelectedSheetId(found.id);
      setSheetUrl(found.url);
      setTargetSubsheet(found.subsheetName || DEFAULT_EVAL_SUBSHEET);
      persistActiveEvalSheetId(found.id, savedSheets);
      onBeforeSwitch?.();

      if (found.url.trim()) {
        onSyncRef.current(
          found.url.trim(),
          found.subsheetName || DEFAULT_EVAL_SUBSHEET,
          false,
          found.id
        );
      }
    },
    [savedSheets, onBeforeSwitch]
  );

  const handleOpenAddModal = useCallback((prefillUrl?: string) => {
    setNewSheetName('');
    setNewSheetUrl(prefillUrl ? prefillUrl.trim() : '');
    setNewSubsheetName(DEFAULT_EVAL_SUBSHEET);
    setAddModalError(null);
    setShowAddModal(true);
  }, []);

  const handleAddNewSheet = useCallback(() => {
    if (!newSheetName.trim() || !newSheetUrl.trim()) {
      setAddModalError('Please enter both a Sheet Name and Google Sheet URL.');
      return;
    }

    const newId = `eval_sheet_${Date.now()}`;
    const newEntry: SavedEvalSheet = {
      id: newId,
      name: newSheetName.trim(),
      url: newSheetUrl.trim(),
      subsheetName: newSubsheetName.trim() || DEFAULT_EVAL_SUBSHEET,
    };

    persistList((prev) => [...prev.filter((s) => s.id !== newId), newEntry], newId);
    setSelectedSheetId(newId);
    setSheetUrl(newEntry.url);
    setTargetSubsheet(newEntry.subsheetName);
    setShowAddModal(false);
    setNewSheetName('');
    setNewSheetUrl('');
    setNewSubsheetName(DEFAULT_EVAL_SUBSHEET);
    setAddModalError(null);
    onBeforeSwitch?.();

    onSyncRef.current(newEntry.url, newEntry.subsheetName, true, newId);
  }, [newSheetName, newSheetUrl, newSubsheetName, persistList, onBeforeSwitch]);

  const handleOpenEditModal = useCallback(() => {
    const current = savedSheets.find((s) => s.id === selectedSheetId) || savedSheets[0];
    if (!current) return;
    setEditSheetName(current.name);
    setEditSheetUrl(sheetUrl || current.url);
    setEditSubsheetName(targetSubsheet || current.subsheetName || DEFAULT_EVAL_SUBSHEET);
    setEditModalError(null);
    setShowEditModal(true);
  }, [savedSheets, selectedSheetId, sheetUrl, targetSubsheet]);

  const handleSaveEditedSheet = useCallback(() => {
    if (!editSheetName.trim()) {
      setEditModalError('Please enter a Sheet Name.');
      return;
    }

    const cleanedUrl = editSheetUrl.trim();
    const cleanedSubsheet = editSubsheetName.trim() || DEFAULT_EVAL_SUBSHEET;

    persistList(
      (prev) =>
        prev.map((s) =>
          s.id === selectedSheetId
            ? {
                ...s,
                name: editSheetName.trim(),
                url: cleanedUrl,
                subsheetName: cleanedSubsheet,
              }
            : s
        ),
      selectedSheetId
    );

    setSheetUrl(cleanedUrl);
    setTargetSubsheet(cleanedSubsheet);
    setShowEditModal(false);
    setEditModalError(null);

    if (cleanedUrl) {
      onSyncRef.current(cleanedUrl, cleanedSubsheet, true, selectedSheetId);
    }
  }, [editSheetName, editSheetUrl, editSubsheetName, selectedSheetId, persistList]);

  const handleDeleteSheet = useCallback(
    (sheetId: string) => {
      if (savedSheets.length <= 1) return;
      if (typeof window !== 'undefined' && !window.confirm('Are you sure you want to remove this saved Google Sheet?')) {
        return;
      }

      const filtered = savedSheets.filter((s) => s.id !== sheetId);
      const nextActive = selectedSheetId === sheetId ? filtered[0] : savedSheets.find((s) => s.id === selectedSheetId) || filtered[0];

      persistList(filtered, nextActive?.id);

      if (selectedSheetId === sheetId && nextActive) {
        setSelectedSheetId(nextActive.id);
        setSheetUrl(nextActive.url);
        setTargetSubsheet(nextActive.subsheetName || DEFAULT_EVAL_SUBSHEET);
        onBeforeSwitch?.();
        if (nextActive.url.trim()) {
          onSyncRef.current(
            nextActive.url.trim(),
            nextActive.subsheetName || DEFAULT_EVAL_SUBSHEET,
            false,
            nextActive.id
          );
        }
      }
    },
    [savedSheets, selectedSheetId, persistList, onBeforeSwitch]
  );

  const markSheetSynced = useCallback(
    (
      sheetId: string | undefined,
      meta: {
        url: string;
        subsheetName: string;
        lastSyncedAt: string;
        totalRows?: number;
        availableIdsCount?: number;
      }
    ) => {
      const targetId = sheetId || selectedSheetId;
      if (!targetId) return;
      persistList(
        (prev) =>
          prev.map((s) =>
            s.id === targetId
              ? {
                  ...s,
                  url: meta.url,
                  subsheetName: meta.subsheetName || s.subsheetName || DEFAULT_EVAL_SUBSHEET,
                  lastSyncedAt: meta.lastSyncedAt,
                  totalRows: meta.totalRows,
                  availableIdsCount: meta.availableIdsCount,
                }
              : s
          ),
        targetId
      );
    },
    [selectedSheetId, persistList]
  );

  const currentSheet = savedSheets.find((s) => s.id === selectedSheetId) || savedSheets[0];

  return {
    savedSheets,
    selectedSheetId,
    currentSheet,
    sheetUrl,
    setSheetUrl,
    targetSubsheet,
    setTargetSubsheet,
    showAddModal,
    setShowAddModal,
    newSheetName,
    setNewSheetName,
    newSheetUrl,
    setNewSheetUrl,
    newSubsheetName,
    setNewSubsheetName,
    addModalError,
    showEditModal,
    setShowEditModal,
    editSheetName,
    setEditSheetName,
    editSheetUrl,
    setEditSheetUrl,
    editSubsheetName,
    setEditSubsheetName,
    editModalError,
    handleSelectSheet,
    handleOpenAddModal,
    handleAddNewSheet,
    handleOpenEditModal,
    handleSaveEditedSheet,
    handleDeleteSheet,
    markSheetSynced,
  };
}

/**
 * Header CTA button matching Result Ops ("+ Add Google Sheet (N)").
 */
export const AddGoogleSheetHeaderButton: React.FC<{
  count: number;
  onClick: () => void;
}> = ({ count, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black font-semibold text-xs transition-colors shadow-sm shrink-0"
  >
    <Plus className="w-3.5 h-3.5" />
    <span>Add Google Sheet ({count})</span>
  </button>
);

interface SavedEvalSheetWideBarProps {
  savedSheets: SavedEvalSheet[];
  selectedSheetId: string;
  sheetUrl: string;
  targetSubsheet: string;
  availableSheets: string[];
  activeSheetName: string;
  lastSyncTime: string | null;
  isLoading: boolean;
  onSelectSheet: (id: string) => void;
  onOpenEditModal: () => void;
  onOpenAddModal: () => void;
  onDeleteSheet: (id: string) => void;
  onChangeSubsheet: (subsheet: string) => void;
  onSync: () => void;
}

/**
 * Full-width Result Ops-style saved sheet & subsheet selector bar (for School-wise Dashboard).
 */
export const SavedEvalSheetWideBar: React.FC<SavedEvalSheetWideBarProps> = ({
  savedSheets,
  selectedSheetId,
  sheetUrl,
  targetSubsheet,
  availableSheets,
  activeSheetName,
  lastSyncTime,
  isLoading,
  onSelectSheet,
  onOpenEditModal,
  onOpenAddModal,
  onDeleteSheet,
  onChangeSubsheet,
  onSync,
}) => {
  const currentSheet = savedSheets.find((s) => s.id === selectedSheetId) || savedSheets[0];

  return (
    <div className="p-5 rounded-2xl bg-[#09090b] border border-[#27272a] shadow-xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#222222] gap-2">
        <div className="flex items-center space-x-2.5">
          <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-white text-xs font-mono font-bold">
            01
          </div>
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
              Active Google Sheet &amp; Subsheet Selector
            </h3>
            <span className="text-[10px] text-zinc-400 font-mono block">
              Switch between your saved Google Sheets without having to re-enter links
            </span>
          </div>
        </div>

        {(lastSyncTime || currentSheet?.lastSyncedAt) && (
          <span className="text-[11px] font-mono text-zinc-400">
            Last synced: <strong className="text-white">{lastSyncTime || currentSheet?.lastSyncedAt}</strong>
          </span>
        )}
      </div>

      {/* Sheet Selector & Actions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        {/* Saved Sheets Dropdown */}
        <div className="md:col-span-5">
          <label className="block text-[10px] uppercase font-mono tracking-wider text-zinc-400 mb-1">
            Select Saved Google Sheet ({savedSheets.length} Available)
          </label>
          <div className="flex items-center space-x-2">
            <CustomDropdown
              size="md"
              className="flex-1 min-w-0"
              minMenuWidth="min-w-[260px] w-full"
              icon={FileSpreadsheet}
              value={selectedSheetId}
              onChange={onSelectSheet}
              placeholder="Select saved sheet"
              options={savedSheets.map((s) => ({
                value: s.id,
                label: s.name,
                sublabel: s.subsheetName ? `Subsheet: ${s.subsheetName}` : undefined,
                badge: s.totalRows ? `${s.totalRows.toLocaleString()} rows` : undefined,
              }))}
            />

            <button
              type="button"
              onClick={onOpenEditModal}
              className="p-2 rounded-xl bg-[#09090b] border border-[#27272a] hover:bg-[#121214] text-zinc-400 hover:text-white transition-colors shrink-0"
              title="Edit name, URL, or target subsheet of this saved sheet"
            >
              <Edit2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAddModal}
              className="p-2 rounded-xl bg-[#09090b] border border-[#27272a] hover:bg-[#121214] text-zinc-400 hover:text-white transition-colors shrink-0"
              title="Save a new Google Sheet link"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Subsheet Selector / Input */}
        <div className="md:col-span-3">
          <label className="block text-[10px] uppercase font-mono tracking-wider text-zinc-400 mb-1">
            Target Subsheet
          </label>
          {availableSheets.length > 1 ? (
            <CustomDropdown
              size="md"
              className="w-full"
              minMenuWidth="min-w-[200px] w-full"
              icon={Layers}
              value={activeSheetName || targetSubsheet}
              placeholder="Select subsheet"
              onChange={onChangeSubsheet}
              options={availableSheets.map((sn) => ({
                value: sn,
                label: sn,
              }))}
            />
          ) : (
            <input
              type="text"
              value={targetSubsheet}
              onChange={(e) => onChangeSubsheet(e.target.value)}
              placeholder="e.g. Total Data"
              className="w-full bg-[#000000] border border-[#27272a] focus:border-white focus:outline-none rounded-xl px-3 py-2 text-xs text-white font-mono transition-colors placeholder-zinc-500"
            />
          )}
        </div>

        {/* Sync Button & Delete Action */}
        <div className="md:col-span-4 flex items-center space-x-2 pt-4 md:pt-0">
          <button
            type="button"
            onClick={onSync}
            disabled={isLoading || !sheetUrl.trim()}
            className="flex-1 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black font-bold text-xs transition-colors shadow-md disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Syncing...' : 'Sync Live Sheet'}</span>
          </button>

          {savedSheets.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteSheet(selectedSheetId)}
              className="p-2.5 rounded-xl border border-[#27272a] hover:bg-rose-500/10 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 transition-colors"
              title="Remove this saved sheet from list"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* URL Display */}
      <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] font-mono text-zinc-500 gap-2 border-t border-[#1a1a1a]">
        <div className="flex items-center space-x-2 truncate">
          <span className="text-zinc-400">Sheet URL:</span>
          <span className="text-zinc-400 truncate max-w-lg">{sheetUrl || 'No URL configured'}</span>
        </div>
        {(activeSheetName || targetSubsheet) && (
          <span className="text-zinc-400 shrink-0">
            Subsheet: <strong className="text-white">{activeSheetName || targetSubsheet}</strong>
          </span>
        )}
      </div>
    </div>
  );
};

interface SavedEvalSheetCompactCardProps {
  savedSheets: SavedEvalSheet[];
  selectedSheetId: string;
  sheetUrl: string;
  onChangeUrl: (url: string) => void;
  targetSubsheet: string;
  availableSheets: string[];
  sheetName: string;
  isTotalDataSheet: boolean;
  isLoadingSheet: boolean;
  totalRows: number;
  availableIdsCount: number;
  availableSchools: string[];
  accentFocusClass?: string;
  onSelectSheet: (id: string) => void;
  onOpenAddModal: () => void;
  onOpenEditModal: () => void;
  onDeleteSheet: (id: string) => void;
  onChangeSubsheet: (subsheet: string) => void;
  onFetchSheet: () => void;
  onShowHelp: () => void;
}

/**
 * Compact Card 01 saved Google Sheet selector (for Schedule ID Extractor and Chief Evaluator Extractor).
 */
export const SavedEvalSheetCompactCard: React.FC<SavedEvalSheetCompactCardProps> = ({
  savedSheets,
  selectedSheetId,
  sheetUrl,
  onChangeUrl,
  targetSubsheet,
  availableSheets,
  sheetName,
  isTotalDataSheet,
  isLoadingSheet,
  totalRows,
  availableIdsCount,
  availableSchools,
  accentFocusClass = 'focus:border-white',
  onSelectSheet,
  onOpenAddModal,
  onOpenEditModal,
  onDeleteSheet,
  onChangeSubsheet,
  onFetchSheet,
  onShowHelp,
}) => {
  return (
    <div className="lg:col-span-4 p-5 rounded-2xl bg-[#09090b] border border-[#27272a] shadow-xl flex flex-col justify-between space-y-4 order-2">
      <div className="space-y-3.5">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#222222]">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded-md bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 text-xs font-mono font-bold">
              01
            </div>
            <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider font-mono">
              Source Google Sheet
            </h3>
          </div>

          {totalRows > 0 ? (
            <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Connected</span>
            </span>
          ) : (
            <span className="text-[10px] font-mono text-zinc-500">Not Connected</span>
          )}
        </div>

        {/* Saved Google Sheet Dropdown + Edit / Add / Delete */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] uppercase font-mono tracking-wider text-zinc-400">
            <span>Saved Google Sheet ({savedSheets.length})</span>
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center space-x-1 text-[10px] text-zinc-300 hover:text-white font-semibold"
              title="Save a new named Google Sheet"
            >
              <Plus className="w-3 h-3" />
              <span>Add New</span>
            </button>
          </div>
          <div className="flex items-center space-x-1.5">
            <CustomDropdown
              size="sm"
              className="flex-1 min-w-0"
              minMenuWidth="min-w-[240px] w-full"
              icon={FileSpreadsheet}
              value={selectedSheetId}
              onChange={onSelectSheet}
              placeholder="Select saved sheet"
              options={savedSheets.map((s) => ({
                value: s.id,
                label: s.name,
                sublabel: s.subsheetName ? `Subsheet: ${s.subsheetName}` : undefined,
                badge: s.totalRows ? `${s.totalRows.toLocaleString()} rows` : undefined,
              }))}
            />

            <button
              type="button"
              onClick={onOpenEditModal}
              className="p-1.5 rounded-lg bg-[#000000] border border-[#27272a] hover:bg-[#121214] text-zinc-400 hover:text-white transition-colors shrink-0"
              title="Edit name, URL, or target subsheet"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>

            {savedSheets.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteSheet(selectedSheetId)}
                className="p-1.5 rounded-lg bg-[#000000] border border-[#27272a] hover:bg-rose-500/10 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 transition-colors shrink-0"
                title="Delete saved sheet"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Direct URL Input */}
        <div className="space-y-1">
          <div className="text-[11px] text-zinc-400 flex items-center justify-between">
            <span>Google Sheet URL:</span>
          </div>
          <div className="relative">
            <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
            <input
              type="text"
              value={sheetUrl}
              onChange={(e) => onChangeUrl(e.target.value)}
              placeholder="Paste published Google Sheet URL..."
              className={`w-full bg-[#000000] border border-[#27272a] ${accentFocusClass} focus:outline-none rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 transition-colors font-mono`}
            />
          </div>
        </div>

        {/* Subsheet Selector when multiple sheets discovered */}
        {availableSheets.length > 1 ? (
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-400 block">
              Target Subsheet
            </span>
            <CustomDropdown
              size="sm"
              className="w-full"
              minMenuWidth="min-w-[200px] w-full"
              icon={Layers}
              value={sheetName || targetSubsheet}
              placeholder="Select subsheet"
              onChange={onChangeSubsheet}
              options={availableSheets.map((sn) => ({
                value: sn,
                label: sn,
              }))}
            />
          </div>
        ) : (
          sheetName &&
          totalRows === 0 && (
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono">
              <span className="text-zinc-400">Target Subsheet:</span>
              <span
                className={`px-2 py-0.5 rounded font-bold ${
                  isTotalDataSheet
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-zinc-800 text-white'
                }`}
              >
                {sheetName} {isTotalDataSheet && '✓'}
              </span>
            </div>
          )
        )}

        {/* Connect Button */}
        <button
          type="button"
          onClick={onFetchSheet}
          disabled={isLoadingSheet}
          className="w-full inline-flex items-center justify-center space-x-2 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-medium text-xs transition-colors border border-zinc-700 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSheet ? 'animate-spin' : ''}`} />
          <span>
            {isLoadingSheet
              ? 'Syncing Google Sheet...'
              : totalRows > 0
              ? 'Re-sync Live Sheet'
              : 'Connect Sheet'}
          </span>
        </button>

        {/* Connected Stats */}
        {totalRows > 0 && (
          <div className="p-3 rounded-xl bg-[#121214] border border-[#27272a] space-y-2 text-[11px] font-mono text-zinc-400">
            <div className="flex justify-between items-center">
              <span className="text-zinc-500">Subsheet:</span>
              <span
                className={`px-2 py-0.5 rounded font-semibold ${
                  isTotalDataSheet
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                    : 'text-white'
                }`}
              >
                {sheetName} {isTotalDataSheet && '✓'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-zinc-500">Total Rows:</span>
              <strong className="text-white">{totalRows.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-zinc-500">Available IDs:</span>
              <strong className="text-white">{availableIdsCount}</strong>
            </div>
            {availableSchools.length > 0 && (
              <div className="flex justify-between items-center">
                <span className="text-zinc-500">Schools:</span>
                <span className="text-zinc-300 truncate max-w-[140px]" title={availableSchools.join(', ')}>
                  {availableSchools.length} Schools
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-[#27272a]">
        <button
          type="button"
          onClick={onShowHelp}
          className="text-[11px] text-zinc-500 hover:text-zinc-300 flex items-center space-x-1.5 font-mono transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>How to publish "Total Data"?</span>
        </button>
      </div>
    </div>
  );
};

interface SavedEvalSheetModalsProps {
  showAddModal: boolean;
  onCloseAddModal: () => void;
  newSheetName: string;
  onChangeNewSheetName: (v: string) => void;
  newSheetUrl: string;
  onChangeNewSheetUrl: (v: string) => void;
  newSubsheetName: string;
  onChangeNewSubsheetName: (v: string) => void;
  addModalError: string | null;
  onAddNewSheet: () => void;

  showEditModal: boolean;
  onCloseEditModal: () => void;
  editSheetName: string;
  onChangeEditSheetName: (v: string) => void;
  editSheetUrl: string;
  onChangeEditSheetUrl: (v: string) => void;
  editSubsheetName: string;
  onChangeEditSubsheetName: (v: string) => void;
  editModalError: string | null;
  onSaveEditedSheet: () => void;
}

/**
 * Shared Add & Edit Google Sheet Modals matching Result Ops styling and validation.
 */
export const SavedEvalSheetModals: React.FC<SavedEvalSheetModalsProps> = ({
  showAddModal,
  onCloseAddModal,
  newSheetName,
  onChangeNewSheetName,
  newSheetUrl,
  onChangeNewSheetUrl,
  newSubsheetName,
  onChangeNewSubsheetName,
  addModalError,
  onAddNewSheet,
  showEditModal,
  onCloseEditModal,
  editSheetName,
  onChangeEditSheetName,
  editSheetUrl,
  onChangeEditSheetUrl,
  editSubsheetName,
  onChangeEditSubsheetName,
  editModalError,
  onSaveEditedSheet,
}) => (
  <>
    {showAddModal && (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-eval-sheet-title"
          className="bg-[#09090b] border border-[#27272a] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl font-sans"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#222222]">
            <div className="flex items-center space-x-2.5">
              <FileSpreadsheet className="w-5 h-5 text-white" />
              <h3 id="add-eval-sheet-title" className="text-sm font-bold text-white">
                Add New Google Sheet
              </h3>
            </div>
            <button
              type="button"
              onClick={onCloseAddModal}
              className="text-zinc-500 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3.5 text-xs">
            {addModalError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px]">
                {addModalError}
              </div>
            )}

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Sheet Name / Label
              </label>
              <input
                type="text"
                value={newSheetName}
                onChange={(e) => onChangeNewSheetName(e.target.value)}
                placeholder="e.g. KIIT University - Oct 2026 MIDSEM"
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Google Sheet URL / Published Web Link
              </label>
              <input
                type="text"
                value={newSheetUrl}
                onChange={(e) => onChangeNewSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
              <span className="text-[10px] text-zinc-500 mt-1 block">
                Ensure sheet link sharing is set to &quot;Anyone with link&quot; or published to web.
              </span>
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Target Subsheet Name
              </label>
              <input
                type="text"
                value={newSubsheetName}
                onChange={(e) => onChangeNewSubsheetName(e.target.value)}
                placeholder="Total Data"
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 flex justify-end space-x-2 border-t border-[#222222]">
            <button
              type="button"
              onClick={onCloseAddModal}
              className="px-4 py-2 rounded-xl border border-[#27272a] text-zinc-300 hover:text-white text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onAddNewSheet}
              className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold"
            >
              Save &amp; Select Sheet
            </button>
          </div>
        </div>
      </div>
    )}

    {showEditModal && (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-eval-sheet-title"
          className="bg-[#09090b] border border-[#27272a] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl font-sans"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#222222]">
            <div className="flex items-center space-x-2.5">
              <Edit2 className="w-5 h-5 text-white" />
              <h3 id="edit-eval-sheet-title" className="text-sm font-bold text-white">
                Edit Sheet Details
              </h3>
            </div>
            <button
              type="button"
              onClick={onCloseEditModal}
              className="text-zinc-500 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3.5 text-xs">
            {editModalError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px]">
                {editModalError}
              </div>
            )}

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Sheet Name / Label
              </label>
              <input
                type="text"
                value={editSheetName}
                onChange={(e) => onChangeEditSheetName(e.target.value)}
                placeholder="e.g. KIIT University - Oct 2026 MIDSEM"
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Google Sheet URL / Published Web Link
              </label>
              <input
                type="text"
                value={editSheetUrl}
                onChange={(e) => onChangeEditSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                Target Subsheet Name
              </label>
              <input
                type="text"
                value={editSubsheetName}
                onChange={(e) => onChangeEditSubsheetName(e.target.value)}
                placeholder="Total Data"
                className="w-full bg-[#000000] border border-[#27272a] rounded-xl px-3 py-2 text-white font-mono focus:border-white focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 flex justify-end space-x-2 border-t border-[#222222]">
            <button
              type="button"
              onClick={onCloseEditModal}
              className="px-4 py-2 rounded-xl border border-[#27272a] text-zinc-300 hover:text-white text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSaveEditedSheet}
              className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold"
            >
              Save Changes &amp; Sync
            </button>
          </div>
        </div>
      </div>
    )}
  </>
);
