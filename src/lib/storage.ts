import type { CockpitSettings, PriorityType, SortKey, StageType, ViewMode } from '../types/cockpit';

const SETTINGS_KEY = 'repo-cockpit:settings:v1';
const UI_PREFS_KEY = 'repo-cockpit:ui-prefs:v1';

export interface UiPrefs {
  viewMode: ViewMode;
  stageFilter: StageType | 'all';
  priorityFilter: PriorityType | 'all';
  stackFilter: string;
  sortBy: SortKey;
}

const DEFAULT_SETTINGS: CockpitSettings = {
  pat: '',
  selectedRepos: [],
};

const DEFAULT_UI_PREFS: UiPrefs = {
  viewMode: 'table',
  stageFilter: 'all',
  priorityFilter: 'all',
  stackFilter: 'all',
  sortBy: 'priority',
};

export function loadSettings(): CockpitSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CockpitSettings>;
    return {
      pat: typeof parsed.pat === 'string' ? parsed.pat : '',
      selectedRepos: Array.isArray(parsed.selectedRepos)
        ? parsed.selectedRepos.filter((r): r is string => typeof r === 'string')
        : [],
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: CockpitSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function clearStoredSettings(): void {
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem(UI_PREFS_KEY);
}

export function loadUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_UI_PREFS };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      viewMode: parsed.viewMode ?? 'table',
      stageFilter: parsed.stageFilter ?? 'all',
      priorityFilter: parsed.priorityFilter ?? 'all',
      stackFilter: typeof parsed.stackFilter === 'string' ? parsed.stackFilter : 'all',
      sortBy: parsed.sortBy ?? 'priority',
    };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
}
