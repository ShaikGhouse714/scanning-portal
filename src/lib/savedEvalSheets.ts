/**
 * Shared persistence helpers for named Evaluation Ops Google Sheets
 * used across Schedule ID Extractor, Chief Evaluator Extractor, and School-wise Dashboard.
 */

export interface SavedEvalSheet {
  id: string;
  name: string;
  url: string;
  subsheetName: string;
  lastSyncedAt?: string;
  totalRows?: number;
  availableIdsCount?: number;
}

export const SAVED_EVAL_SHEETS_KEY = 'scantrack_saved_eval_sheets_v1';
export const ACTIVE_EVAL_SHEET_ID_KEY = 'scantrack_active_eval_sheet_id_v1';
export const LEGACY_EVAL_URL_KEY = 'eval_ops_master_sheet_url';
export const EVAL_SHEETS_UPDATED_EVENT = 'scantrack-eval-sheets-updated';

export const DEFAULT_EVAL_SUBSHEET = 'Total Data';

function buildDefaultSheet(initialUrl = ''): SavedEvalSheet {
  return {
    id: 'eval_sheet_default',
    name: initialUrl ? 'Master Eval Sheet (Total Data)' : 'Master Eval Sheet',
    url: initialUrl,
    subsheetName: DEFAULT_EVAL_SUBSHEET,
  };
}

/**
 * Loads saved Evaluation Ops Google Sheets and the active sheet ID from localStorage,
 * migrating any legacy single-URL value automatically.
 */
export function loadSavedEvalSheetsState(): {
  sheets: SavedEvalSheet[];
  activeId: string;
} {
  if (typeof window === 'undefined') {
    const def = buildDefaultSheet();
    return { sheets: [def], activeId: def.id };
  }

  try {
    const raw = localStorage.getItem(SAVED_EVAL_SHEETS_KEY);
    const savedActiveId = localStorage.getItem(ACTIVE_EVAL_SHEET_ID_KEY) || '';

    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sheets: SavedEvalSheet[] = parsed
          .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
          .map((item) => ({
            id: item.id,
            name: item.name,
            url: typeof item.url === 'string' ? item.url : '',
            subsheetName:
              typeof item.subsheetName === 'string' && item.subsheetName.trim()
                ? item.subsheetName
                : DEFAULT_EVAL_SUBSHEET,
            lastSyncedAt: item.lastSyncedAt,
            totalRows: typeof item.totalRows === 'number' ? item.totalRows : undefined,
            availableIdsCount: typeof item.availableIdsCount === 'number' ? item.availableIdsCount : undefined,
          }));

        if (sheets.length > 0) {
          const active = sheets.find((s) => s.id === savedActiveId) || sheets[0];
          return { sheets, activeId: active.id };
        }
      }
    }

    const legacyUrl = (localStorage.getItem(LEGACY_EVAL_URL_KEY) || '').trim();
    const initialSheet = buildDefaultSheet(legacyUrl);
    return { sheets: [initialSheet], activeId: initialSheet.id };
  } catch {
    const def = buildDefaultSheet();
    return { sheets: [def], activeId: def.id };
  }
}

/**
 * Saves the full list of Evaluation Ops Google Sheets and optional active sheet ID to localStorage.
 */
export function persistSavedEvalSheets(sheets: SavedEvalSheet[], activeId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SAVED_EVAL_SHEETS_KEY, JSON.stringify(sheets));
    const resolvedActiveId =
      activeId || localStorage.getItem(ACTIVE_EVAL_SHEET_ID_KEY) || sheets[0]?.id || '';
    if (resolvedActiveId) {
      localStorage.setItem(ACTIVE_EVAL_SHEET_ID_KEY, resolvedActiveId);
      const activeSheet = sheets.find((s) => s.id === resolvedActiveId) || sheets[0];
      if (activeSheet?.url) {
        localStorage.setItem(LEGACY_EVAL_URL_KEY, activeSheet.url);
      }
    }
    window.dispatchEvent(new CustomEvent(EVAL_SHEETS_UPDATED_EVENT));
  } catch {
    // localStorage fallback
  }
}

/**
 * Updates the active Evaluation Ops sheet ID in localStorage.
 */
export function persistActiveEvalSheetId(sheetId: string, sheets?: SavedEvalSheet[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_EVAL_SHEET_ID_KEY, sheetId);
    if (sheets) {
      const found = sheets.find((s) => s.id === sheetId);
      if (found) {
        localStorage.setItem(LEGACY_EVAL_URL_KEY, found.url || '');
      }
    }
    window.dispatchEvent(new CustomEvent(EVAL_SHEETS_UPDATED_EVENT));
  } catch {
    // localStorage fallback
  }
}
