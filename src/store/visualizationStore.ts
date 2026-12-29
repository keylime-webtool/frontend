import { useCallback } from 'react';
import { create } from 'zustand';

export type Theme = 'light' | 'dark';

export const DATE_FORMATS = [
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'MM-DD-YYYY',
] as const;

export type DateFormat = typeof DATE_FORMATS[number];

export type TimeFormat = '24h' | '12h';

/**
 * FR-111/FR-117: shared entries-per-page options for paginated lists,
 * defaulting to the compact 5-entry page; the backend caps at 100.
 * The `FAILURE_*` names are the original FR-111 exports, kept as
 * aliases so existing consumers keep working.
 */
export const LIST_PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100] as const;
export const DEFAULT_LIST_PAGE_SIZE = 5;

export function isListPageSizeOption(value: unknown): value is number {
  return (LIST_PAGE_SIZE_OPTIONS as readonly number[]).includes(value as number);
}

export const FAILURE_PAGE_SIZE_OPTIONS = LIST_PAGE_SIZE_OPTIONS;
export const DEFAULT_FAILURE_PAGE_SIZE = DEFAULT_LIST_PAGE_SIZE;
export const isFailurePageSizeOption = isListPageSizeOption;

export const INCIDENT_PAGE_SIZE_OPTIONS = LIST_PAGE_SIZE_OPTIONS;
export const DEFAULT_INCIDENT_PAGE_SIZE = DEFAULT_LIST_PAGE_SIZE;
export const isIncidentPageSizeOption = isListPageSizeOption;

export type IntegrationsViewMode = 'list' | 'topology';

interface VisualizationState {
  theme: Theme;
  autoRefresh: boolean;
  refreshInterval: number;
  defaultTimeRange: string;
  showChartLabels: boolean;
  tablePageSize: number;
  failureListPageSize: number;
  alertListPageSize: number;
  incidentListPageSize: number;
  timezone: string;
  timezoneAutoDetect: boolean;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  integrationsViewMode: IntegrationsViewMode;
  setTheme: (theme: Theme) => void;
  setAutoRefresh: (enabled: boolean) => void;
  setRefreshInterval: (seconds: number) => void;
  setDefaultTimeRange: (range: string) => void;
  setShowChartLabels: (show: boolean) => void;
  setTablePageSize: (size: number) => void;
  setFailureListPageSize: (size: number) => void;
  setAlertListPageSize: (size: number) => void;
  setIncidentListPageSize: (size: number) => void;
  setTimezone: (tz: string) => void;
  setTimezoneAutoDetect: (auto: boolean) => void;
  setDateFormat: (format: DateFormat) => void;
  setTimeFormat: (format: TimeFormat) => void;
  setIntegrationsViewMode: (mode: IntegrationsViewMode) => void;
}

const STORAGE_KEY = 'visualization-settings';

function loadSettings(): Partial<VisualizationState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSettings(state: Partial<VisualizationState>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    theme: state.theme,
    autoRefresh: state.autoRefresh,
    refreshInterval: state.refreshInterval,
    defaultTimeRange: state.defaultTimeRange,
    showChartLabels: state.showChartLabels,
    tablePageSize: state.tablePageSize,
    failureListPageSize: state.failureListPageSize,
    alertListPageSize: state.alertListPageSize,
    incidentListPageSize: state.incidentListPageSize,
    timezone: state.timezone,
    timezoneAutoDetect: state.timezoneAutoDetect,
    dateFormat: state.dateFormat,
    timeFormat: state.timeFormat,
    integrationsViewMode: state.integrationsViewMode,
  }));
}

function getBrowserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

type SettableKey = Exclude<keyof VisualizationState, `set${string}`>;

function createPersistedSetter<K extends SettableKey>(
  key: K,
  set: (fn: (s: VisualizationState) => Partial<VisualizationState>) => void,
): (value: VisualizationState[K]) => void {
  return (value) =>
    set((s) => {
      const next = { ...s, [key]: value };
      saveSettings(next);
      return { [key]: value } as Partial<VisualizationState>;
    });
}

const saved = loadSettings();
const initialTheme = (saved.theme as Theme) ?? 'light';
applyTheme(initialTheme);

const initialAutoDetect = saved.timezoneAutoDetect ?? true;
const initialTimezone = initialAutoDetect ? getBrowserTimezone() : (saved.timezone ?? getBrowserTimezone());
const initialDateFormat: DateFormat = (DATE_FORMATS as readonly string[]).includes(saved.dateFormat as string)
  ? (saved.dateFormat as DateFormat)
  : 'DD-MM-YYYY';
const initialTimeFormat: TimeFormat = saved.timeFormat === '12h' ? '12h' : '24h';
const initialIntegrationsViewMode: IntegrationsViewMode =
  saved.integrationsViewMode === 'list' ? 'list' : 'topology';
// A stale or hand-edited persisted value falls back to the FR-111 default.
const initialFailureListPageSize = isFailurePageSizeOption(saved.failureListPageSize)
  ? saved.failureListPageSize
  : DEFAULT_FAILURE_PAGE_SIZE;
// FR-117: same stale-value fallback for the Alert Center preference.
const initialAlertListPageSize = isListPageSizeOption(saved.alertListPageSize)
  ? saved.alertListPageSize
  : DEFAULT_LIST_PAGE_SIZE;
// FR-121/FR-122: same fallback for the Incident list preference.
const initialIncidentListPageSize = isListPageSizeOption(saved.incidentListPageSize)
  ? saved.incidentListPageSize
  : DEFAULT_LIST_PAGE_SIZE;

export const useVisualizationStore = create<VisualizationState>((set) => ({
  theme: initialTheme,
  autoRefresh: saved.autoRefresh ?? true,
  refreshInterval: saved.refreshInterval ?? 30,
  defaultTimeRange: saved.defaultTimeRange ?? '24h',
  showChartLabels: saved.showChartLabels ?? true,
  tablePageSize: saved.tablePageSize ?? 25,
  failureListPageSize: initialFailureListPageSize,
  alertListPageSize: initialAlertListPageSize,
  incidentListPageSize: initialIncidentListPageSize,
  timezone: initialTimezone,
  timezoneAutoDetect: initialAutoDetect,
  dateFormat: initialDateFormat,
  timeFormat: initialTimeFormat,
  integrationsViewMode: initialIntegrationsViewMode,
  setTheme: (theme) => {
    applyTheme(theme);
    set((s) => { const next = { ...s, theme }; saveSettings(next); return { theme }; });
  },
  setAutoRefresh: createPersistedSetter('autoRefresh', set),
  setRefreshInterval: createPersistedSetter('refreshInterval', set),
  setDefaultTimeRange: createPersistedSetter('defaultTimeRange', set),
  setShowChartLabels: createPersistedSetter('showChartLabels', set),
  setTablePageSize: createPersistedSetter('tablePageSize', set),
  setFailureListPageSize: createPersistedSetter('failureListPageSize', set),
  setAlertListPageSize: createPersistedSetter('alertListPageSize', set),
  setIncidentListPageSize: createPersistedSetter('incidentListPageSize', set),
  setTimezone: createPersistedSetter('timezone', set),
  setTimezoneAutoDetect: (timezoneAutoDetect) =>
    set((s) => {
      const timezone = timezoneAutoDetect ? getBrowserTimezone() : s.timezone;
      const next = { ...s, timezoneAutoDetect, timezone };
      saveSettings(next);
      return { timezoneAutoDetect, timezone };
    }),
  setDateFormat: createPersistedSetter('dateFormat', set),
  setTimeFormat: createPersistedSetter('timeFormat', set),
  setIntegrationsViewMode: createPersistedSetter('integrationsViewMode', set),
}));

export { formatTimestamp } from '@/utils/format';
import { formatTimestamp } from '@/utils/format';

export function useFormatTimestamp() {
  const timezone = useVisualizationStore((s) => s.timezone);
  const dateFormat = useVisualizationStore((s) => s.dateFormat);
  const timeFormat = useVisualizationStore((s) => s.timeFormat);
  return useCallback(
    (value: string | number | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      formatTimestamp(value, timezone, dateFormat, timeFormat, options),
    [timezone, dateFormat, timeFormat],
  );
}
