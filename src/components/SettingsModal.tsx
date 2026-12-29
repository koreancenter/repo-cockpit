import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderCode,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { fetchUserRepos, type RateLimitInfo } from '../lib/github';
import { formatRelativeTime } from '../lib/parsers';
import { buildSettingsBackupJson, parseSettingsBackupJson } from '../lib/storage';
import type {
  CockpitSettings,
  GitHubRepoSummary,
  IdeScheme,
  TokenProfile,
} from '../types/cockpit';

interface SettingsModalProps {
  open: boolean;
  settings: CockpitSettings;
  onClose: () => void;
  onSaveAndSync: (nextSettings: CockpitSettings, rateLimit?: RateLimitInfo) => Promise<void>;
  onCloudPull: (syncSecret: string) => Promise<{ count: number; selectedRepos: string[] }>;
  onCloudPush: (syncSecret: string) => Promise<{ count: number }>;
  onOpenPortfolio: () => void;
  onResetAll: () => Promise<void>;
}

function buildInitialProfiles(settings: CockpitSettings): TokenProfile[] {
  if (settings.tokenProfiles && settings.tokenProfiles.length > 0) {
    return settings.tokenProfiles;
  }
  return [
    {
      id: 'default',
      label: '기본 토큰',
      pat: settings.pat || '',
    },
  ];
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaveAndSync,
  onCloudPull,
  onCloudPush,
  onOpenPortfolio,
  onResetAll,
}: SettingsModalProps) {
  const [profiles, setProfiles] = useState<TokenProfile[]>(() => buildInitialProfiles(settings));
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => buildInitialProfiles(settings)[0]?.id ?? 'default',
  );
  const [repoTokenMap, setRepoTokenMap] = useState<Record<string, string>>(
    () => settings.repoTokenMap ?? {},
  );
  const [showPat, setShowPat] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<string[]>(settings.selectedRepos);
  const [localRootPath, setLocalRootPath] = useState(settings.localRootPath ?? '');
  const [ideScheme, setIdeScheme] = useState<IdeScheme>(settings.ideScheme ?? 'vscode');
  const [customStackMap, setCustomStackMap] = useState<Record<string, string>>(
    settings.customStackMap ?? {},
  );
  const [syncSecret, setSyncSecret] = useState(settings.syncSecret ?? '');
  const [showSyncSecret, setShowSyncSecret] = useState(false);
  const [autoCloudSync, setAutoCloudSync] = useState(Boolean(settings.autoCloudSync));
  const [cloudBusy, setCloudBusy] = useState<'pull' | 'push' | null>(null);

  const [reposByProfile, setReposByProfile] = useState<Record<string, GitHubRepoSummary[]>>({});
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | undefined>(undefined);
  const [repoFilter, setRepoFilter] = useState('');
  const [hideForks, setHideForks] = useState(true);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  const availableRepos = useMemo(
    () => (activeProfile ? (reposByProfile[activeProfile.id] ?? []) : []),
    [activeProfile, reposByProfile],
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    return availableRepos.filter((repo) => {
      if (hideForks && (repo.isFork || repo.archived)) return false;
      if (!q) return true;
      return (
        repo.fullName.toLowerCase().includes(q) ||
        repo.description.toLowerCase().includes(q)
      );
    });
  }, [availableRepos, repoFilter, hideForks]);

  if (!open || !activeProfile) return null;

  const updateActiveProfile = (patch: Partial<TokenProfile>) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p)),
    );
  };

  const handleAddProfile = () => {
    const nextId = `profile-${Date.now().toString(36)}`;
    const nextProfile: TokenProfile = {
      id: nextId,
      label: `토큰 ${profiles.length + 1}`,
      pat: '',
    };
    setProfiles((prev) => [...prev, nextProfile]);
    setActiveProfileId(nextId);
    setShowPat(false);
    setError(null);
    setNotice(null);
  };

  const handleRemoveActiveProfile = () => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== activeProfile.id);
    setProfiles(remaining);
    setActiveProfileId(remaining[0].id);
    setRepoTokenMap((prev) => {
      const next: Record<string, string> = {};
      for (const [repo, pid] of Object.entries(prev)) {
        if (pid !== activeProfile.id) next[repo] = pid;
      }
      return next;
    });
  };

  const handleFetchRepos = async () => {
    if (!activeProfile.pat.trim()) {
      setError('Fine-grained PAT를 먼저 입력하세요.');
      return;
    }
    setLoadingRepos(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchUserRepos(activeProfile.pat.trim());
      setReposByProfile((prev) => ({ ...prev, [activeProfile.id]: result.repos }));
      updateActiveProfile({ login: result.login });
      setRateLimit(result.rateLimit);
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장소 목록을 불러오지 못했습니다.');
    } finally {
      setLoadingRepos(false);
    }
  };

  const toggleRepo = (fullName: string) => {
    setSelectedRepos((prev) => {
      const exists = prev.includes(fullName);
      if (exists) {
        return prev.filter((item) => item !== fullName);
      }
      setRepoTokenMap((map) => ({ ...map, [fullName]: activeProfile.id }));
      return [...prev, fullName];
    });
  };

  const handleExportBackup = () => {
    const json = buildSettingsBackupJson({
      pat: '',
      selectedRepos,
      localRootPath: localRootPath.trim(),
      ideScheme,
      customStackMap,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'repo-cockpit-settings.json';
    link.click();
    URL.revokeObjectURL(url);
    setError(null);
    setNotice('설정을 JSON으로 내보냈습니다. (GitHub 토큰은 제외됨)');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseSettingsBackupJson(text);
      setSelectedRepos(restored.selectedRepos);
      setLocalRootPath(restored.localRootPath ?? '');
      setIdeScheme(restored.ideScheme ?? 'vscode');
      setCustomStackMap(restored.customStackMap ?? {});
      setError(null);
      setNotice(
        `백업에서 저장소 ${restored.selectedRepos.length}개 설정을 불러왔습니다. 저장 및 동기화를 눌러 적용하세요.`,
      );
    } catch (err) {
      setNotice(null);
      setError(err instanceof Error ? err.message : '백업 파일을 읽지 못했습니다.');
    }
  };

  const validProfiles = profiles
    .map((p) => ({ ...p, pat: p.pat.trim(), label: p.label.trim() || '토큰 프로필' }))
    .filter((p) => Boolean(p.pat));

  const handleCloudPullClick = async () => {
    if (!syncSecret.trim()) {
      setError('클라우드 동기화 키(Sync Key)를 먼저 입력하세요.');
      return;
    }
    setCloudBusy('pull');
    setError(null);
    setNotice(null);
    try {
      const result = await onCloudPull(syncSecret.trim());
      setSelectedRepos(result.selectedRepos);
      setNotice(`Cloudflare D1에서 저장소 ${result.count}개 캐시와 Allowlist를 불러왔습니다.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '클라우드 불러오기에 실패했습니다.');
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudPushClick = async () => {
    if (!syncSecret.trim()) {
      setError('클라우드 동기화 키(Sync Key)를 먼저 입력하세요.');
      return;
    }
    setCloudBusy('push');
    setError(null);
    setNotice(null);
    try {
      const result = await onCloudPush(syncSecret.trim());
      setNotice(`현재 캐시된 저장소 ${result.count}개를 Cloudflare D1에 업로드했습니다.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '클라우드 업로드에 실패했습니다.');
    } finally {
      setCloudBusy(null);
    }
  };

  const handleSave = async () => {
    if (validProfiles.length === 0) {
      setError('GitHub PAT를 최소 1개 이상 입력하세요.');
      return;
    }
    if (selectedRepos.length === 0) {
      setError('추적할 저장소를 최소 1개 이상 선택하세요.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveAndSync(
        {
          pat: validProfiles[0].pat,
          tokenProfiles: validProfiles,
          repoTokenMap,
          selectedRepos,
          localRootPath: localRootPath.trim(),
          ideScheme,
          customStackMap,
          syncSecret: syncSecret.trim(),
          autoCloudSync,
        },
        rateLimit,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '동기화 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    await onResetAll();
    setProfiles([{ id: 'default', label: '기본 토큰', pat: '' }]);
    setActiveProfileId('default');
    setRepoTokenMap({});
    setSelectedRepos([]);
    setLocalRootPath('');
    setIdeScheme('vscode');
    setCustomStackMap({});
    setReposByProfile({});
    setConfirmReset(false);
    onClose();
  };

  const profileLabelById = new Map(profiles.map((p) => [p.id, p.label]));

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[8vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="rc-glass-modal flex max-h-[82vh] w-full max-w-2xl flex-col rounded-xl text-[var(--text-main)]">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            <h2 id="settings-modal-title" className="text-sm font-semibold tracking-tight">
              GitHub 연결 및 저장소 설정
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 닫기"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* 다중 계정/조직 토큰 프로필 탭 */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-main)]">
                읽기 전용 GitHub 토큰 프로필
              </span>
              <span className="text-[11.5px] text-[var(--text-tertiary)]">
                권한: Contents · Metadata · Actions(선택) 읽기 전용
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => {
                      setActiveProfileId(profile.id);
                      setShowPat(false);
                      setError(null);
                    }}
                    className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors duration-150 ${
                      isActive
                        ? 'border-[var(--border-luminous)] bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>{profile.label || '토큰 프로필'}</span>
                    {profile.login && (
                      <span className="font-mono-code text-[10.5px] text-[var(--text-tertiary)]">
                        @{profile.login}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleAddProfile}
                className="flex h-7 items-center gap-1 rounded-md border border-dashed border-[var(--border-hairline)] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
              >
                <Plus className="h-3 w-3" strokeWidth={1.75} />
                <span>프로필 추가</span>
              </button>
            </div>

            {/* 활성 프로필 이름 + PAT 입력 */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <input
                type="text"
                aria-label="토큰 프로필 이름"
                value={activeProfile.label}
                onChange={(e) => updateActiveProfile({ label: e.target.value })}
                placeholder="예: 개인 계정 / 조직명"
                className="h-9 w-36 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
              />

              <div className="relative min-w-[200px] flex-1">
                <input
                  id="github-pat-input"
                  type={showPat ? 'text' : 'password'}
                  aria-label="읽기 전용 GitHub 토큰"
                  value={activeProfile.pat}
                  onChange={(e) => updateActiveProfile({ pat: e.target.value })}
                  placeholder="github_pat_..."
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono-code h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-3 pr-9 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPat((v) => !v)}
                  aria-label={showPat ? '토큰 숨기기' : '토큰 보기'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                >
                  {showPat ? (
                    <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ) : (
                    <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleFetchRepos}
                disabled={loadingRepos || !activeProfile.pat.trim()}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-luminous)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-main)] transition-colors duration-150 hover:bg-[var(--bg-hover)] disabled:opacity-40"
              >
                {loadingRepos && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />}
                <span>저장소 불러오기</span>
              </button>

              {profiles.length > 1 && (
                <button
                  type="button"
                  onClick={handleRemoveActiveProfile}
                  title="이 프로필 삭제"
                  aria-label="이 프로필 삭제"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-tertiary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <p className="mt-1.5 text-[11.5px] text-[var(--text-tertiary)]">
              개인 계정과 조직 저장소를 함께 추적하려면 프로필을 추가해 각 토큰에서 저장소를 선택하세요.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rc-jewel-rose rc-jewel-inlay rounded-r-md bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-main)]"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rc-jewel-emerald rc-jewel-inlay rounded-r-md bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)]"
            >
              {notice}
            </div>
          )}

          {/* 저장소 선택 섹션 */}
          <div className="border-t border-[var(--border-hairline)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[var(--text-main)]">
                  추적 대상 저장소 선택
                </span>
                <span className="tnum text-[11.5px] text-[var(--text-muted)]">
                  {selectedRepos.length}개 선택됨
                </span>
                {activeProfile.login && (
                  <span className="font-mono-code text-[11.5px] text-[var(--text-tertiary)]">
                    @{activeProfile.login}
                  </span>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                <input
                  type="checkbox"
                  checked={hideForks}
                  onChange={(e) => setHideForks(e.target.checked)}
                  className="accent-[var(--accent-focus)]"
                />
                <span>포크·보관 저장소 숨기기</span>
              </label>
            </div>

            {availableRepos.length > 0 ? (
              <>
                <div className="relative mt-2.5">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    aria-label="저장소 이름 또는 설명으로 필터"
                    value={repoFilter}
                    onChange={(e) => setRepoFilter(e.target.value)}
                    placeholder="저장소 이름 또는 설명으로 필터"
                    className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-8 pr-3 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
                  />
                </div>

                <div className="mt-2.5 max-h-52 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  {filteredRepos.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-[var(--text-tertiary)]">
                      조건에 맞는 저장소가 없습니다.
                    </div>
                  ) : (
                    filteredRepos.map((repo) => {
                      const checked = selectedRepos.includes(repo.fullName);
                      const rel = formatRelativeTime(repo.pushedAt);
                      return (
                        <button
                          key={repo.fullName}
                          type="button"
                          onClick={() => toggleRepo(repo.fullName)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] ${
                            checked ? 'bg-[var(--bg-active)]' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                                  : 'border-[var(--border-luminous)] bg-transparent'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-code truncate text-xs font-medium text-[var(--text-main)]">
                                  {repo.fullName}
                                </span>
                                {repo.isPrivate && (
                                  <Lock
                                    className="h-3 w-3 shrink-0 text-[var(--text-tertiary)]"
                                    strokeWidth={1.75}
                                  />
                                )}
                              </div>
                              {repo.description && (
                                <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-muted)]">
                                  {repo.description}
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            className={`tnum shrink-0 text-[11.5px] ${
                              rel.isStale ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {rel.label}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : selectedRepos.length > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  현재 선택된 저장소 목록입니다. 저장소를 추가하거나 변경하려면 위에서 저장소 불러오기를 누르세요.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedRepos.map((fullName) => {
                    const mappedLabel = profileLabelById.get(repoTokenMap[fullName] ?? '');
                    return (
                      <span
                        key={fullName}
                        className="font-mono-code flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] text-[var(--text-secondary)]"
                      >
                        <span>{fullName}</span>
                        {profiles.length > 1 && mappedLabel && (
                          <span className="font-sans text-[10.5px] text-[var(--text-tertiary)]">
                            · {mappedLabel}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleRepo(fullName)}
                          aria-label={`${fullName} 제거`}
                          className="text-[var(--text-tertiary)] hover:text-[var(--text-main)]"
                        >
                          <X className="h-3 w-3" strokeWidth={1.75} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-5 text-center text-xs text-[var(--text-tertiary)]">
                토큰을 입력하고 <strong className="font-medium text-[var(--text-secondary)]">저장소 불러오기</strong>를 누르면 추적할 저장소를 선택할 수 있습니다.
              </div>
            )}
          </div>

          {/* 로컬 IDE 바로 열기 & 설정 백업 */}
          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex items-center gap-2">
              <FolderCode className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
              <span className="text-xs font-medium text-[var(--text-main)]">
                로컬 IDE 바로 열기 · 설정 백업
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="IDE 선택"
                value={ideScheme}
                onChange={(e) => setIdeScheme(e.target.value as IdeScheme)}
                className="h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] focus:border-[var(--border-luminous)] focus:outline-none"
              >
                <option value="vscode">VS Code</option>
                <option value="cursor">Cursor</option>
                <option value="windsurf">Windsurf</option>
              </select>

              <input
                type="text"
                aria-label="로컬 개발 루트 경로"
                value={localRootPath}
                onChange={(e) => setLocalRootPath(e.target.value)}
                placeholder="로컬 루트 경로 예: /home/user/Developer"
                spellCheck={false}
                className="font-mono-code h-8 min-w-[240px] flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11.5px] text-[var(--text-tertiary)]">
                문서 리더에서 로컬 폴더를 바로 엽니다. 백업 파일에는 토큰이 포함되지 않습니다.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>설정 내보내기</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>설정 가져오기</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* 클라우드 멀티 디바이스 동기화 & 공개 포트폴리오 (Cloudflare D1) */}
          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                <span className="text-xs font-medium text-[var(--text-main)]">
                  클라우드 동기화 · 공개 포트폴리오
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPortfolio();
                }}
                className="flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-main)]"
              >
                <span>/portfolio 미리보기</span>
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <input
                  type={showSyncSecret ? 'text' : 'password'}
                  aria-label="클라우드 동기화 키"
                  value={syncSecret}
                  onChange={(e) => setSyncSecret(e.target.value)}
                  placeholder="SYNC_SECRET (Cloudflare Pages 시크릿)"
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono-code h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-3 pr-8 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowSyncSecret((v) => !v)}
                  aria-label={showSyncSecret ? '동기화 키 숨기기' : '동기화 키 보기'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                >
                  {showSyncSecret ? (
                    <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ) : (
                    <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCloudPullClick()}
                disabled={cloudBusy !== null || !syncSecret.trim()}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)] disabled:opacity-40"
              >
                {cloudBusy === 'pull' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                ) : (
                  <CloudDownload className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>불러오기</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCloudPushClick()}
                disabled={cloudBusy !== null || !syncSecret.trim()}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)] disabled:opacity-40"
              >
                {cloudBusy === 'push' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>올리기</span>
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={autoCloudSync}
                onChange={(e) => setAutoCloudSync(e.target.checked)}
                className="accent-[var(--accent-focus)]"
              />
              <span>GitHub 동기화 완료 시 Cloudflare D1로 메타데이터 자동 업로드 (PAT 제외)</span>
            </label>
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-5 py-3.5">
          <button
            type="button"
            onClick={handleReset}
            className={`flex h-9 items-center gap-1.5 rounded-md px-3 text-xs transition-colors duration-150 ${
              confirmReset
                ? 'rc-jewel-rose border border-[var(--border-luminous)] bg-[var(--bg-canvas)] text-[var(--jewel-ink)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{confirmReset ? '정말 모두 삭제할까요? 다시 클릭' : '로컬 데이터 초기화'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || validProfiles.length === 0 || selectedRepos.length === 0}
              className="flex h-9 items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />}
              <span>저장 및 동기화</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
