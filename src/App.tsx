import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  FolderGit2,
  KeyRound,
  LayoutGrid,
  RefreshCw,
  Search,
  Settings,
  Table2,
  X,
} from 'lucide-react';
import { MasterTableView } from './components/MasterTableView';

const DocumentReaderDrawer = lazy(() =>
  import('./components/DocumentReaderDrawer').then((m) => ({
    default: m.DocumentReaderDrawer,
  })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  })),
);
const StageBoardView = lazy(() =>
  import('./components/StageBoardView').then((m) => ({
    default: m.StageBoardView,
  })),
);
const TimelineView = lazy(() =>
  import('./components/TimelineView').then((m) => ({
    default: m.TimelineView,
  })),
);
const PortfolioView = lazy(() =>
  import('./components/PortfolioView').then((m) => ({
    default: m.PortfolioView,
  })),
);

function isPortfolioPath(): boolean {
  return (
    window.location.pathname === '/portfolio' ||
    window.location.pathname.startsWith('/portfolio/')
  );
}
import {
  clearAllCachedData,
  getAllCachedRepos,
  getAllDevNotes,
  getCachedSyncMeta,
  saveCachedRepos,
  saveCachedSyncMeta,
  saveDevNote,
  upsertCachedRepo,
} from './lib/db';
import { pullFromCloud, pushToCloud } from './lib/cloudSync';
import {
  syncSelectedRepos,
  syncSingleRepo,
  type RateLimitInfo,
} from './lib/github';
import { formatSyncClock } from './lib/parsers';
import {
  clearStoredSettings,
  hasAnyPat,
  loadSettings,
  loadUiPrefs,
  resolvePatForRepo,
  saveSettings,
  saveUiPrefs,
} from './lib/storage';
import {
  PRIORITY_ORDER,
  type CockpitSettings,
  type DevNote,
  type PriorityType,
  type RepoMeta,
  type SortKey,
  type StageType,
  type SyncStatus,
  type ViewMode,
} from './types/cockpit';

const VIEW_TABS: { id: ViewMode; label: string; icon: typeof Table2 }[] = [
  { id: 'table', label: '테이블', icon: Table2 },
  { id: 'board', label: '단계 보드', icon: LayoutGrid },
  { id: 'timeline', label: '타임라인', icon: CalendarRange },
];

export default function App() {
  const initialPrefs = useMemo(() => loadUiPrefs(), []);

  const [isPortfolioRoute, setIsPortfolioRoute] = useState<boolean>(() => isPortfolioPath());
  const [settings, setSettings] = useState<CockpitSettings>(() => loadSettings());
  const [repos, setRepos] = useState<RepoMeta[]>([]);
  const [devNotes, setDevNotes] = useState<Record<string, DevNote>>({});
  const [cacheLoaded, setCacheLoaded] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>(initialPrefs.viewMode);
  const [stageFilter, setStageFilter] = useState<StageType | 'all'>(initialPrefs.stageFilter);
  const [priorityFilter, setPriorityFilter] = useState<PriorityType | 'all'>(
    initialPrefs.priorityFilter,
  );
  const [stackFilter, setStackFilter] = useState<string>(initialPrefs.stackFilter);
  const [sortBy, setSortBy] = useState<SortKey>(initialPrefs.sortBy);
  const [searchQuery, setSearchQuery] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState<string | null>(null);
  const [highlightedRepoFullName, setHighlightedRepoFullName] = useState<string | null>(null);
  const [refreshingRepo, setRefreshingRepo] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    isSyncing: false,
    lastSyncedAt: null,
    rateLimitRemaining: null,
    rateLimitTotal: null,
    error: null,
  });

  // 브라우저 뒤로/앞으로 탐색 시 /portfolio 라우트 동기화
  useEffect(() => {
    const handlePopState = () => setIsPortfolioRoute(isPortfolioPath());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateRoute = useCallback((path: '/' | '/portfolio') => {
    window.history.pushState(null, '', path);
    setIsPortfolioRoute(path === '/portfolio');
  }, []);

  // 앱 실행 시 네트워크를 기다리지 않고 IndexedDB 캐시 즉시 로드
  useEffect(() => {
    let active = true;
    Promise.all([getAllCachedRepos(), getCachedSyncMeta(), getAllDevNotes()])
      .then(([cachedRepos, cachedMeta, cachedNotes]) => {
        if (!active) return;
        setRepos(cachedRepos);
        setDevNotes(cachedNotes);
        setSyncStatus((prev) => ({
          ...prev,
          lastSyncedAt: cachedMeta.lastSyncedAt,
          rateLimitRemaining: cachedMeta.rateLimitRemaining,
          rateLimitTotal: cachedMeta.rateLimitTotal,
        }));
      })
      .catch(() => {
        // IndexedDB 접근 불가 환경에서도 빈 상태로 정상 동작
      })
      .finally(() => {
        if (active) setCacheLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // UI 필터/뷰 상태 LocalStorage 영속화
  useEffect(() => {
    saveUiPrefs({
      viewMode,
      stageFilter,
      priorityFilter,
      stackFilter,
      sortBy,
    });
  }, [viewMode, stageFilter, priorityFilter, stackFilter, sortBy]);

  const runFullSync = useCallback(
    async (
      targetSettings: CockpitSettings,
      initialRateLimit?: RateLimitInfo,
    ) => {
      if (!hasAnyPat(targetSettings) || targetSettings.selectedRepos.length === 0) {
        return;
      }

      setSyncStatus((prev) => ({
        ...prev,
        isSyncing: true,
        error: null,
      }));

      try {
        const existingMap = new Map(repos.map((r) => [r.fullName, r]));
        const { repos: synced, errors, rateLimit } = await syncSelectedRepos(
          (fullName) => resolvePatForRepo(targetSettings, fullName),
          targetSettings.selectedRepos,
          existingMap,
          targetSettings.customStackMap,
        );

        const nowIso = new Date().toISOString();
        const remaining =
          rateLimit.remaining ?? initialRateLimit?.remaining ?? syncStatus.rateLimitRemaining;
        const total = rateLimit.total ?? initialRateLimit?.total ?? syncStatus.rateLimitTotal;

        await Promise.all([
          saveCachedRepos(synced),
          saveCachedSyncMeta({
            lastSyncedAt: nowIso,
            rateLimitRemaining: remaining,
            rateLimitTotal: total,
          }),
        ]);

        setRepos(synced);
        setSyncStatus({
          isSyncing: false,
          lastSyncedAt: nowIso,
          rateLimitRemaining: remaining,
          rateLimitTotal: total,
          error: errors.length > 0 ? errors.join(' / ') : null,
        });

        // 선택적 자동 클라우드 동기화 (Cloudflare D1, PAT 제외)
        if (targetSettings.autoCloudSync && targetSettings.syncSecret?.trim()) {
          pushToCloud(targetSettings.syncSecret.trim(), {
            repos: synced,
            selectedRepos: targetSettings.selectedRepos,
            customStackMap: targetSettings.customStackMap,
          }).catch((cloudErr) => {
            setSyncStatus((prev) => ({
              ...prev,
              error:
                cloudErr instanceof Error
                  ? `클라우드 자동 업로드 실패: ${cloudErr.message}`
                  : '클라우드 자동 업로드 실패',
            }));
          });
        }
      } catch (err) {
        setSyncStatus((prev) => ({
          ...prev,
          isSyncing: false,
          error: err instanceof Error ? err.message : '동기화에 실패했습니다.',
        }));
      }
    },
    [repos, syncStatus.rateLimitRemaining, syncStatus.rateLimitTotal],
  );

  const handleSaveAndSync = useCallback(
    async (nextSettings: CockpitSettings, rateLimit?: RateLimitInfo) => {
      saveSettings(nextSettings);
      setSettings(nextSettings);
      await runFullSync(nextSettings, rateLimit);
    },
    [runFullSync],
  );

  const handleCloudPull = useCallback(
    async (syncSecret: string) => {
      const snapshot = await pullFromCloud(syncSecret);
      const nextSettings: CockpitSettings = {
        ...settings,
        selectedRepos:
          snapshot.selectedRepos.length > 0 ? snapshot.selectedRepos : settings.selectedRepos,
        customStackMap:
          Object.keys(snapshot.customStackMap).length > 0
            ? snapshot.customStackMap
            : settings.customStackMap,
        syncSecret,
      };
      saveSettings(nextSettings);
      setSettings(nextSettings);
      await saveCachedRepos(snapshot.repos);
      if (snapshot.updatedAt) {
        await saveCachedSyncMeta({
          lastSyncedAt: snapshot.updatedAt,
          rateLimitRemaining: syncStatus.rateLimitRemaining,
          rateLimitTotal: syncStatus.rateLimitTotal,
        });
      }
      setRepos(snapshot.repos);
      setSyncStatus((prev) => ({
        ...prev,
        lastSyncedAt: snapshot.updatedAt ?? prev.lastSyncedAt,
        error: null,
      }));
      return {
        count: snapshot.repos.length,
        selectedRepos: nextSettings.selectedRepos,
      };
    },
    [settings, syncStatus.rateLimitRemaining, syncStatus.rateLimitTotal],
  );

  const handleCloudPush = useCallback(
    async (syncSecret: string) => {
      const result = await pushToCloud(syncSecret, {
        repos,
        selectedRepos: settings.selectedRepos,
        customStackMap: settings.customStackMap,
      });
      const nextSettings: CockpitSettings = { ...settings, syncSecret };
      saveSettings(nextSettings);
      setSettings(nextSettings);
      return { count: result.count };
    },
    [repos, settings],
  );

  const handleRefreshSingleRepo = useCallback(
    async (repo: RepoMeta) => {
      const { pat, profileId } = resolvePatForRepo(settings, repo.fullName);
      if (!pat.trim()) {
        setSettingsOpen(true);
        return;
      }
      setRefreshingRepo(repo.fullName);
      setSyncStatus((prev) => ({ ...prev, error: null }));
      try {
        const { repo: updated, rateLimit } = await syncSingleRepo(
          pat,
          repo.fullName,
          repo,
          settings.customStackMap,
          profileId,
        );
        await upsertCachedRepo(updated);
        const nowIso = new Date().toISOString();
        const remaining = rateLimit.remaining ?? syncStatus.rateLimitRemaining;
        const total = rateLimit.total ?? syncStatus.rateLimitTotal;

        await saveCachedSyncMeta({
          lastSyncedAt: nowIso,
          rateLimitRemaining: remaining,
          rateLimitTotal: total,
        });

        setRepos((prev) =>
          prev.map((item) => (item.fullName === updated.fullName ? updated : item)),
        );
        setSyncStatus((prev) => ({
          ...prev,
          lastSyncedAt: nowIso,
          rateLimitRemaining: remaining,
          rateLimitTotal: total,
        }));
      } catch (err) {
        setSyncStatus((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : `${repo.title} 새로고침 실패`,
        }));
      } finally {
        setRefreshingRepo(null);
      }
    },
    [settings, syncStatus.rateLimitRemaining, syncStatus.rateLimitTotal],
  );

  const handleSaveDevNote = useCallback((fullName: string, content: string) => {
    const note: DevNote = {
      fullName,
      content,
      updatedAt: new Date().toISOString(),
    };
    setDevNotes((prev) => {
      if (content.trim() === '') {
        const next = { ...prev };
        delete next[fullName];
        return next;
      }
      return { ...prev, [fullName]: note };
    });
    void saveDevNote(note);
  }, []);

  const handleResetAll = useCallback(async () => {
    clearStoredSettings();
    await clearAllCachedData();
    setSettings({ pat: '', selectedRepos: [] });
    setRepos([]);
    setDevNotes({});
    setSelectedRepoFullName(null);
    setStageFilter('all');
    setPriorityFilter('all');
    setStackFilter('all');
    setSearchQuery('');
    setSyncStatus({
      isSyncing: false,
      lastSyncedAt: null,
      rateLimitRemaining: null,
      rateLimitTotal: null,
      error: null,
    });
  }, []);

  const allStacks = useMemo(() => {
    const set = new Set<string>();
    for (const r of repos) {
      for (const s of r.stack) set.add(s);
      for (const i of r.infra) set.add(i);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = repos.filter((repo) => {
      if (viewMode === 'table') {
        if (stageFilter !== 'all' && repo.stage !== stageFilter) return false;
        if (priorityFilter !== 'all' && repo.priority !== priorityFilter) return false;
        if (
          stackFilter !== 'all' &&
          !repo.stack.includes(stackFilter) &&
          !repo.infra.includes(stackFilter)
        ) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        repo.title,
        repo.fullName,
        repo.description,
        repo.nextAction,
        repo.lastCommitMessage,
        repo.targetWindow,
        ...repo.stack,
        ...repo.infra,
        ...repo.tools,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (diff !== 0) return diff;
        return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
      }
      if (sortBy === 'pushedAt') {
        return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
      }
      return a.title.localeCompare(b.title, 'ko');
    });
    return sorted;
  }, [repos, viewMode, stageFilter, priorityFilter, stackFilter, searchQuery, sortBy]);

  const selectedRepo = useMemo(
    () => repos.find((r) => r.fullName === selectedRepoFullName) ?? null,
    [repos, selectedRepoFullName],
  );

  const canSync = hasAnyPat(settings) && settings.selectedRepos.length > 0;
  const syncClock = formatSyncClock(syncStatus.lastSyncedAt);

  // 전역 키보드 단축키 (/, 1/2/3, r, j/k, Enter)
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen || selectedRepoFullName) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === '1') {
        setViewMode('table');
        return;
      }
      if (e.key === '2') {
        setViewMode('board');
        return;
      }
      if (e.key === '3') {
        setViewMode('timeline');
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        if (canSync && !syncStatus.isSyncing) {
          void runFullSync(settings);
        }
        return;
      }

      if (viewMode === 'table' && filteredRepos.length > 0) {
        if (e.key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          const idx = filteredRepos.findIndex((r) => r.fullName === highlightedRepoFullName);
          const nextIdx = idx < 0 ? 0 : Math.min(filteredRepos.length - 1, idx + 1);
          setHighlightedRepoFullName(filteredRepos[nextIdx].fullName);
          return;
        }
        if (e.key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          const idx = filteredRepos.findIndex((r) => r.fullName === highlightedRepoFullName);
          const nextIdx = idx <= 0 ? 0 : idx - 1;
          setHighlightedRepoFullName(filteredRepos[nextIdx].fullName);
          return;
        }
        if (e.key === 'Enter' && highlightedRepoFullName) {
          const target = filteredRepos.find((r) => r.fullName === highlightedRepoFullName);
          if (target) {
            e.preventDefault();
            setSelectedRepoFullName(target.fullName);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settingsOpen,
    selectedRepoFullName,
    canSync,
    syncStatus.isSyncing,
    runFullSync,
    settings,
    viewMode,
    filteredRepos,
    highlightedRepoFullName,
  ]);

  if (isPortfolioRoute) {
    return (
      <Suspense fallback={null}>
        <PortfolioView onBackToCockpit={() => navigateRoute('/')} />
      </Suspense>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-main)]">
      {/* 상단 헤더 바 (48px 고정) */}
      <header className="no-print flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4">
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            <span className="text-sm font-semibold tracking-tight text-[var(--text-main)]">
              Repo Cockpit
            </span>
          </div>

          <nav
            aria-label="뷰 전환"
            className="flex h-8 items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
          >
            {VIEW_TABS.map(({ id, label, icon: Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  className={`flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {/* 빠른 검색 */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
              strokeWidth={1.75}
            />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="저장소, 스택, 작업 검색"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="저장소, 스택, 작업 검색"
              className="h-8 w-56 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-8 pr-7 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
            />
            {!searchQuery && (
              <kbd
                aria-hidden="true"
                className="font-mono-code pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-[var(--border-hairline)] px-1 text-[10px] text-[var(--text-tertiary)]"
              >
                /
              </kbd>
            )}
          </div>

          {/* 동기화 및 API 한도 상태 */}
          <div className="tnum hidden items-center gap-2 px-1 text-[11.5px] text-[var(--text-muted)] md:flex">
            <span>
              {syncStatus.isSyncing
                ? '동기화 중...'
                : syncClock
                  ? `동기화 ${syncClock}`
                  : canSync
                    ? '동기화 대기'
                    : '미연결'}
            </span>
            {syncStatus.rateLimitRemaining !== null && (
              <>
                <span className="text-[var(--text-tertiary)]">·</span>
                <span>
                  API {syncStatus.rateLimitRemaining}/{syncStatus.rateLimitTotal}
                </span>
              </>
            )}
          </div>

          {/* 동기화 버튼 */}
          <button
            type="button"
            disabled={!canSync || syncStatus.isSyncing}
            onClick={() => void runFullSync(settings)}
            className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
            title={
              canSync ? '선택된 저장소 전체 동기화' : 'GitHub 토큰 연결 후 활성화됩니다'
            }
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncStatus.isSyncing ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>동기화</span>
          </button>

          {/* 설정 버튼 */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="설정 열기"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* 동기화 오류 배너 */}
      {syncStatus.error && (
        <div className="no-print flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2">
          <div className="rc-jewel-rose rc-jewel-inlay pl-3 text-xs text-[var(--text-main)]">
            {syncStatus.error}
          </div>
          <button
            type="button"
            onClick={() => setSyncStatus((prev) => ({ ...prev, error: null }))}
            aria-label="오류 메시지 닫기"
            className="text-[var(--text-tertiary)] hover:text-[var(--text-main)]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* 메인 캔버스 */}
      {cacheLoaded && repos.length === 0 ? (
        <main className="no-print flex flex-1 items-center justify-center p-6">
          <section className="w-full max-w-md border-t border-[var(--border-hairline)] pt-6">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="rc-jewel-sapphire rc-jewel-dot" />
              <span>로컬 전용 읽기 모드</span>
            </div>

            <h1 className="mt-2.5 text-lg font-semibold tracking-tight text-[var(--text-main)]">
              추적할 GitHub 저장소를 연결하세요
            </h1>

            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              읽기 전용 Fine-grained PAT를 브라우저 로컬에만 저장하고, 선택한 저장소의
              <span className="font-mono-code mx-1 text-[var(--text-main)]">package.json</span>과
              <span className="font-mono-code mx-1 text-[var(--text-main)]">SPEC.md</span>
              문서를 한 화면에 불러옵니다.
            </p>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex h-9 items-center gap-2 rounded-md bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>GitHub 연결 설정</span>
              </button>
              <span className="text-[11.5px] text-[var(--text-tertiary)]">
                토큰은 외부 서버로 전송되지 않습니다
              </span>
            </div>
          </section>
        </main>
      ) : (
        <main className="no-print flex flex-1 flex-col overflow-hidden">
          {viewMode === 'table' && (
            <MasterTableView
              repos={filteredRepos}
              allStacks={allStacks}
              selectedRepoFullName={selectedRepoFullName}
              highlightedRepoFullName={highlightedRepoFullName}
              refreshingRepo={refreshingRepo}
              stageFilter={stageFilter}
              priorityFilter={priorityFilter}
              stackFilter={stackFilter}
              sortBy={sortBy}
              onStageFilterChange={setStageFilter}
              onPriorityFilterChange={setPriorityFilter}
              onStackFilterChange={setStackFilter}
              onSortChange={setSortBy}
              onSelectRepo={(repo) => setSelectedRepoFullName(repo.fullName)}
              onRefreshRepo={(repo) => void handleRefreshSingleRepo(repo)}
            />
          )}

          {viewMode === 'board' && (
            <Suspense fallback={null}>
              <StageBoardView
                repos={filteredRepos}
                selectedRepoFullName={selectedRepoFullName}
                onSelectRepo={(repo) => setSelectedRepoFullName(repo.fullName)}
              />
            </Suspense>
          )}

          {viewMode === 'timeline' && (
            <Suspense fallback={null}>
              <TimelineView
                repos={filteredRepos}
                selectedRepoFullName={selectedRepoFullName}
                onSelectRepo={(repo) => setSelectedRepoFullName(repo.fullName)}
              />
            </Suspense>
          )}
        </main>
      )}

      {/* 설정 모달 */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            onClose={() => setSettingsOpen(false)}
            onSaveAndSync={handleSaveAndSync}
            onCloudPull={handleCloudPull}
            onCloudPush={handleCloudPush}
            onOpenPortfolio={() => navigateRoute('/portfolio')}
            onResetAll={handleResetAll}
          />
        </Suspense>
      )}

      {/* 우측 슬라이드 통합 문서 리더 */}
      {selectedRepo && (
        <Suspense fallback={null}>
          <DocumentReaderDrawer
            repo={selectedRepo}
            devNote={devNotes[selectedRepo.fullName]}
            isRefreshing={refreshingRepo === selectedRepo.fullName}
            localRootPath={settings.localRootPath}
            ideScheme={settings.ideScheme}
            onClose={() => setSelectedRepoFullName(null)}
            onRefreshRepo={(repo) => void handleRefreshSingleRepo(repo)}
            onSaveDevNote={handleSaveDevNote}
          />
        </Suspense>
      )}
    </div>
  );
}
