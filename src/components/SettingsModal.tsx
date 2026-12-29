import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  FolderCode,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { fetchUserRepos, type RateLimitInfo } from '../lib/github';
import { formatRelativeTime } from '../lib/parsers';
import { buildSettingsBackupJson, parseSettingsBackupJson } from '../lib/storage';
import type { CockpitSettings, GitHubRepoSummary, IdeScheme } from '../types/cockpit';

interface SettingsModalProps {
  open: boolean;
  settings: CockpitSettings;
  onClose: () => void;
  onSaveAndSync: (nextSettings: CockpitSettings, rateLimit?: RateLimitInfo) => Promise<void>;
  onResetAll: () => Promise<void>;
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaveAndSync,
  onResetAll,
}: SettingsModalProps) {
  const [pat, setPat] = useState(settings.pat);
  const [showPat, setShowPat] = useState(false);
  const [selectedRepos, setSelectedRepos] = useState<string[]>(settings.selectedRepos);
  const [localRootPath, setLocalRootPath] = useState(settings.localRootPath ?? '');
  const [ideScheme, setIdeScheme] = useState<IdeScheme>(settings.ideScheme ?? 'vscode');
  const [customStackMap, setCustomStackMap] = useState<Record<string, string>>(
    settings.customStackMap ?? {},
  );

  const [availableRepos, setAvailableRepos] = useState<GitHubRepoSummary[]>([]);
  const [accountLogin, setAccountLogin] = useState<string | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | undefined>(undefined);
  const [repoFilter, setRepoFilter] = useState('');
  const [hideForks, setHideForks] = useState(true);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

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

  if (!open) return null;

  const handleFetchRepos = async () => {
    if (!pat.trim()) {
      setError('Fine-grained PAT를 먼저 입력하세요.');
      return;
    }
    setLoadingRepos(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchUserRepos(pat.trim());
      setAvailableRepos(result.repos);
      setAccountLogin(result.login);
      setRateLimit(result.rateLimit);
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장소 목록을 불러오지 못했습니다.');
    } finally {
      setLoadingRepos(false);
    }
  };

  const toggleRepo = (fullName: string) => {
    setSelectedRepos((prev) =>
      prev.includes(fullName)
        ? prev.filter((item) => item !== fullName)
        : [...prev, fullName],
    );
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

  const handleSave = async () => {
    if (!pat.trim()) {
      setError('GitHub PAT를 입력하세요.');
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
          pat: pat.trim(),
          selectedRepos,
          localRootPath: localRootPath.trim(),
          ideScheme,
          customStackMap,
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
    setPat('');
    setSelectedRepos([]);
    setLocalRootPath('');
    setIdeScheme('vscode');
    setCustomStackMap({});
    setAvailableRepos([]);
    setAccountLogin(null);
    setConfirmReset(false);
    onClose();
  };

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
          {/* PAT 입력 섹션 */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="github-pat-input" className="text-xs font-medium text-[var(--text-main)]">
                읽기 전용 GitHub 토큰
              </label>
              <span className="text-[11.5px] text-[var(--text-tertiary)]">
                권한: Contents · Metadata 읽기 전용
              </span>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id="github-pat-input"
                  type={showPat ? 'text' : 'password'}
                  value={pat}
                  onChange={(e) => setPat(e.target.value)}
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
                disabled={loadingRepos || !pat.trim()}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-luminous)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-main)] transition-colors duration-150 hover:bg-[var(--bg-hover)] disabled:opacity-40"
              >
                {loadingRepos && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />}
                <span>저장소 불러오기</span>
              </button>
            </div>

            <p className="mt-1.5 text-[11.5px] text-[var(--text-tertiary)]">
              토큰은 브라우저 로컬에만 저장되며 GitHub API 직접 요청 외 외부 서버로 전송되지 않습니다.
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
                {accountLogin && (
                  <span className="font-mono-code text-[11.5px] text-[var(--text-tertiary)]">
                    @{accountLogin}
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

                <div className="mt-2.5 max-h-56 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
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
                  {selectedRepos.map((fullName) => (
                    <span
                      key={fullName}
                      className="font-mono-code flex h-7 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] text-[var(--text-secondary)]"
                    >
                      <span>{fullName}</span>
                      <button
                        type="button"
                        onClick={() => toggleRepo(fullName)}
                        aria-label={`${fullName} 제거`}
                        className="text-[var(--text-tertiary)] hover:text-[var(--text-main)]"
                      >
                        <X className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-5 text-center text-xs text-[var(--text-tertiary)]">
                토큰을 입력하고 <strong className="font-medium text-[var(--text-secondary)]">저장소 불러오기</strong>를 누르면 추적할 저장소를 선택할 수 있습니다.
              </div>
            )}
          </div>

          {/* 로컬 IDE 바로 열기 & 설정 백업 */}
          <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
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
              disabled={saving || !pat.trim() || selectedRepos.length === 0}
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
