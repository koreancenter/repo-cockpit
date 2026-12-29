import type {
  CockpitSettings,
  IdeScheme,
  PriorityType,
  SortKey,
  StageType,
  TokenProfile,
  ViewMode,
} from '../types/cockpit';

const SETTINGS_KEY = 'repo-cockpit:settings:v1';
const UI_PREFS_KEY = 'repo-cockpit:ui-prefs:v1';

const VALID_IDE_SCHEMES = new Set<IdeScheme>(['vscode', 'cursor', 'windsurf']);

export interface UiPrefs {
  viewMode: ViewMode;
  stageFilter: StageType | 'all';
  priorityFilter: PriorityType | 'all';
  stackFilter: string;
  sortBy: SortKey;
}

export interface SettingsBackupPayload {
  version: 1;
  exportedAt: string;
  selectedRepos: string[];
  localRootPath?: string;
  ideScheme?: IdeScheme;
  customStackMap?: Record<string, string>;
}

const DEFAULT_SETTINGS: CockpitSettings = {
  pat: '',
  tokenProfiles: [],
  repoTokenMap: {},
  selectedRepos: [],
  localRootPath: '',
  ideScheme: 'vscode',
  customStackMap: {},
  syncSecret: '',
  autoCloudSync: false,
};

const DEFAULT_UI_PREFS: UiPrefs = {
  viewMode: 'table',
  stageFilter: 'all',
  priorityFilter: 'all',
  stackFilter: 'all',
  sortBy: 'priority',
};

function sanitizeCustomStackMap(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof val === 'string' && key.trim() && val.trim()) {
      out[key.trim()] = val.trim();
    }
  }
  return out;
}

function sanitizeTokenProfiles(input: unknown, legacyPat: string): TokenProfile[] {
  const list: TokenProfile[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<TokenProfile>;
      if (typeof rec.id === 'string' && typeof rec.pat === 'string' && rec.pat.trim()) {
        list.push({
          id: rec.id,
          label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : '토큰 프로필',
          pat: rec.pat.trim(),
          login: typeof rec.login === 'string' ? rec.login : undefined,
        });
      }
    }
  }
  if (list.length === 0 && legacyPat.trim()) {
    list.push({
      id: 'default',
      label: '기본 토큰',
      pat: legacyPat.trim(),
    });
  }
  return list;
}

function sanitizeRepoTokenMap(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [repo, profileId] of Object.entries(input as Record<string, unknown>)) {
    if (typeof repo === 'string' && typeof profileId === 'string' && repo.trim() && profileId.trim()) {
      out[repo.trim()] = profileId.trim();
    }
  }
  return out;
}

export function loadSettings(): CockpitSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CockpitSettings>;
    const scheme =
      typeof parsed.ideScheme === 'string' && VALID_IDE_SCHEMES.has(parsed.ideScheme as IdeScheme)
        ? (parsed.ideScheme as IdeScheme)
        : 'vscode';
    const legacyPat = typeof parsed.pat === 'string' ? parsed.pat : '';
    const tokenProfiles = sanitizeTokenProfiles(parsed.tokenProfiles, legacyPat);
    return {
      pat: tokenProfiles[0]?.pat ?? legacyPat,
      tokenProfiles,
      repoTokenMap: sanitizeRepoTokenMap(parsed.repoTokenMap),
      selectedRepos: Array.isArray(parsed.selectedRepos)
        ? parsed.selectedRepos.filter((r): r is string => typeof r === 'string')
        : [],
      localRootPath: typeof parsed.localRootPath === 'string' ? parsed.localRootPath : '',
      ideScheme: scheme,
      customStackMap: sanitizeCustomStackMap(parsed.customStackMap),
      syncSecret: typeof parsed.syncSecret === 'string' ? parsed.syncSecret : '',
      autoCloudSync: Boolean(parsed.autoCloudSync),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function resolvePatForRepo(
  settings: CockpitSettings,
  fullName: string,
): { pat: string; profileId?: string } {
  const profiles = settings.tokenProfiles ?? [];
  const mappedId = settings.repoTokenMap?.[fullName];
  if (mappedId) {
    const found = profiles.find((p) => p.id === mappedId);
    if (found?.pat) return { pat: found.pat, profileId: found.id };
  }
  if (profiles[0]?.pat) {
    return { pat: profiles[0].pat, profileId: profiles[0].id };
  }
  return { pat: settings.pat };
}

export function hasAnyPat(settings: CockpitSettings): boolean {
  if (settings.pat.trim()) return true;
  return Boolean(settings.tokenProfiles?.some((p) => p.pat.trim()));
}

export function saveSettings(settings: CockpitSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function clearStoredSettings(): void {
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem(UI_PREFS_KEY);
}

/**
 * 보안상 GitHub PAT를 제외한 설정(Allowlist, 로컬 IDE 경로, 커스텀 스택 매핑)만 JSON으로 내보냅니다.
 */
export function buildSettingsBackupJson(settings: CockpitSettings): string {
  const payload: SettingsBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    selectedRepos: settings.selectedRepos,
    localRootPath: settings.localRootPath?.trim() || '',
    ideScheme: settings.ideScheme ?? 'vscode',
    customStackMap: sanitizeCustomStackMap(settings.customStackMap),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * 백업 JSON 파일을 검증하고 안전하게 파싱합니다. (PAT는 절대 가져오지 않음)
 */
export function parseSettingsBackupJson(
  jsonText: string,
): Omit<CockpitSettings, 'pat'> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('올바른 JSON 파일이 아닙니다.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('설정 백업 형식이 올바르지 않습니다.');
  }

  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record.selectedRepos)) {
    throw new Error('백업 파일에 selectedRepos 목록이 없습니다.');
  }

  const selectedRepos = Array.from(
    new Set(
      record.selectedRepos
        .filter((r): r is string => typeof r === 'string' && r.includes('/'))
        .map((r) => r.trim()),
    ),
  );

  const ideScheme =
    typeof record.ideScheme === 'string' && VALID_IDE_SCHEMES.has(record.ideScheme as IdeScheme)
      ? (record.ideScheme as IdeScheme)
      : 'vscode';

  return {
    selectedRepos,
    localRootPath: typeof record.localRootPath === 'string' ? record.localRootPath.trim() : '',
    ideScheme,
    customStackMap: sanitizeCustomStackMap(record.customStackMap),
  };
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
