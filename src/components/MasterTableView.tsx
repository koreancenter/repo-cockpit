import { ExternalLink, Globe, Lock, RefreshCw } from 'lucide-react';
import { formatRelativeTime } from '../lib/parsers';
import {
  CI_STATUS_META,
  PRIORITY_META,
  STAGE_META,
  STAGE_ORDER,
  type PriorityType,
  type RepoMeta,
  type SortKey,
  type StageType,
} from '../types/cockpit';

interface MasterTableViewProps {
  repos: RepoMeta[];
  allStacks: string[];
  selectedRepoFullName: string | null;
  highlightedRepoFullName: string | null;
  refreshingRepo: string | null;
  stageFilter: StageType | 'all';
  priorityFilter: PriorityType | 'all';
  stackFilter: string;
  sortBy: SortKey;
  onStageFilterChange: (stage: StageType | 'all') => void;
  onPriorityFilterChange: (priority: PriorityType | 'all') => void;
  onStackFilterChange: (stack: string) => void;
  onSortChange: (sort: SortKey) => void;
  onSelectRepo: (repo: RepoMeta) => void;
  onRefreshRepo: (repo: RepoMeta) => void;
}

function CompactChips({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <span className="text-xs text-[var(--text-tertiary)]">-</span>;
  }
  const visible = items.slice(0, 3);
  const extra = items.length - visible.length;
  return (
    <div className="flex items-center gap-1 overflow-hidden">
      {visible.map((item) => (
        <span
          key={item}
          className="font-mono-code inline-flex h-6 shrink-0 items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] text-[var(--text-muted)]"
        >
          {item}
        </span>
      ))}
      {extra > 0 && (
        <span className="tnum shrink-0 text-[11px] text-[var(--text-tertiary)]">+{extra}</span>
      )}
    </div>
  );
}

export function MasterTableView({
  repos,
  allStacks,
  selectedRepoFullName,
  highlightedRepoFullName,
  refreshingRepo,
  stageFilter,
  priorityFilter,
  stackFilter,
  sortBy,
  onStageFilterChange,
  onPriorityFilterChange,
  onStackFilterChange,
  onSortChange,
  onSelectRepo,
  onRefreshRepo,
}: MasterTableViewProps) {
  const hasFilters =
    stageFilter !== 'all' || priorityFilter !== 'all' || stackFilter !== 'all';

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* 필터 & 정렬 바 */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* 단계 필터 */}
          <select
            aria-label="단계 필터"
            value={stageFilter}
            onChange={(e) => onStageFilterChange(e.target.value as StageType | 'all')}
            className="h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] focus:border-[var(--border-luminous)] focus:outline-none"
          >
            <option value="all">단계: 전체</option>
            {STAGE_ORDER.map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_META[stage].label}
              </option>
            ))}
          </select>

          {/* 우선순위 필터 */}
          <select
            aria-label="우선순위 필터"
            value={priorityFilter}
            onChange={(e) => onPriorityFilterChange(e.target.value as PriorityType | 'all')}
            className="h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] focus:border-[var(--border-luminous)] focus:outline-none"
          >
            <option value="all">우선순위: 전체</option>
            <option value="P0">P0 집중</option>
            <option value="P1">P1 다음</option>
            <option value="P2">P2 대기</option>
          </select>

          {/* 스택 필터 */}
          <select
            aria-label="스택 필터"
            value={stackFilter}
            onChange={(e) => onStackFilterChange(e.target.value)}
            className="h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] focus:border-[var(--border-luminous)] focus:outline-none"
          >
            <option value="all">스택: 전체</option>
            {allStacks.map((stack) => (
              <option key={stack} value={stack}>
                {stack}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                onStageFilterChange('all');
                onPriorityFilterChange('all');
                onStackFilterChange('all');
              }}
              className="h-7 rounded px-2 text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
            >
              필터 초기화
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="tnum text-[11.5px] text-[var(--text-muted)]">
            {repos.length}개 프로젝트
          </span>
          <select
            aria-label="정렬 기준"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
            className="h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)] focus:border-[var(--border-luminous)] focus:outline-none"
          >
            <option value="priority">정렬: 우선순위순</option>
            <option value="pushedAt">정렬: 최근 커밋순</option>
            <option value="title">정렬: 이름순</option>
          </select>
        </div>
      </div>

      {/* 마스터 테이블 */}
      <div className="flex-1 overflow-auto">
        {repos.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-xs text-[var(--text-tertiary)]">
            현재 필터 또는 검색 조건에 일치하는 저장소가 없습니다.
          </div>
        ) : (
          <table className="w-full min-w-[1040px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] text-[11.5px] font-medium text-[var(--text-muted)]">
              <tr className="border-b border-[var(--border-hairline)]">
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">앱 이름</th>
                <th scope="col" className="px-3 py-2.5 font-medium">단계</th>
                <th scope="col" className="px-3 py-2.5 font-medium">우선순위</th>
                <th scope="col" className="px-3 py-2.5 font-medium">목표 시점</th>
                <th scope="col" className="px-3 py-2.5 font-medium">스택 &amp; 인프라</th>
                <th scope="col" className="px-3 py-2.5 font-medium">개발 툴</th>
                <th scope="col" className="px-3 py-2.5 font-medium">상태</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">최근 커밋</th>
                <th scope="col" className="px-3 py-2.5 font-medium">다음 작업</th>
                <th scope="col" className="py-2.5 pl-3 pr-4 text-right font-medium">링크</th>
              </tr>
            </thead>
            <tbody>
              {repos.map((repo) => {
                const stageInfo = STAGE_META[repo.stage];
                const priorityInfo = PRIORITY_META[repo.priority];
                const relTime = formatRelativeTime(repo.pushedAt);
                const isSelected = selectedRepoFullName === repo.fullName;
                const isHighlighted = highlightedRepoFullName === repo.fullName;
                const combinedStack = Array.from(new Set([...repo.stack, ...repo.infra]));
                const isRefreshing = refreshingRepo === repo.fullName;

                return (
                  <tr
                    key={repo.fullName}
                    onClick={() => onSelectRepo(repo)}
                    className={`h-12 cursor-pointer border-b border-[var(--border-hairline)] transition-colors duration-150 ${
                      isSelected
                        ? 'bg-[var(--bg-active)]'
                        : isHighlighted
                          ? 'bg-[var(--bg-hover)] outline-1 -outline-offset-1 outline-[var(--border-luminous)]'
                          : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {/* 앱 이름 */}
                    <td className="max-w-[220px] py-2 pl-4 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-[var(--text-main)]">
                          {repo.title}
                        </span>
                        {repo.isPrivate && (
                          <Lock
                            className="h-3 w-3 shrink-0 text-[var(--text-tertiary)]"
                            strokeWidth={1.75}
                          />
                        )}
                      </div>
                      <div className="font-mono-code truncate text-[11px] text-[var(--text-tertiary)]">
                        {repo.fullName}
                      </div>
                    </td>

                    {/* 단계 */}
                    <td className="whitespace-nowrap px-3 py-2">
                      <div className={`flex items-center gap-2 text-xs ${stageInfo.jewelClass}`}>
                        <span
                          className={
                            stageInfo.outlineDot ? 'rc-jewel-dot-outline' : 'rc-jewel-dot'
                          }
                        />
                        <span
                          className={
                            repo.stage === 'untracked'
                              ? 'text-[var(--text-tertiary)]'
                              : 'rc-jewel-label'
                          }
                        >
                          {stageInfo.label}
                        </span>
                      </div>
                    </td>

                    {/* 우선순위 */}
                    <td className="tnum whitespace-nowrap px-3 py-2">
                      <span className={`text-xs font-medium ${priorityInfo.jewelClass} rc-jewel-label`}>
                        {priorityInfo.label}
                      </span>
                    </td>

                    {/* 목표 시점 */}
                    <td className="tnum font-mono-code whitespace-nowrap px-3 py-2 text-xs text-[var(--text-secondary)]">
                      {repo.targetWindow || 'Backlog'}
                    </td>

                    {/* 스택 & 인프라 */}
                    <td className="max-w-[230px] px-3 py-2">
                      <CompactChips items={combinedStack} />
                    </td>

                    {/* 개발 툴 */}
                    <td className="max-w-[180px] px-3 py-2">
                      <CompactChips items={repo.tools} />
                    </td>

                    {/* 경량 GitHub 상태 신호 (CI 도트 · PR · 이슈) */}
                    <td className="tnum whitespace-nowrap px-3 py-2 text-xs">
                      {repo.signals &&
                      (repo.signals.ciStatus !== 'none' ||
                        repo.signals.openPrCount > 0 ||
                        repo.signals.openIssueCount > 0) ? (
                        <div className="flex items-center gap-2">
                          {repo.signals.ciStatus !== 'none' && (
                            <span
                              title={CI_STATUS_META[repo.signals.ciStatus].label}
                              className={`inline-flex items-center ${CI_STATUS_META[repo.signals.ciStatus].jewelClass}`}
                            >
                              <span className="rc-jewel-dot" />
                            </span>
                          )}
                          {(repo.signals.openPrCount > 0 || repo.signals.openIssueCount > 0) && (
                            <span className="text-[11.5px] text-[var(--text-muted)]">
                              {repo.signals.openPrCount > 0 ? `PR ${repo.signals.openPrCount}` : ''}
                              {repo.signals.openPrCount > 0 && repo.signals.openIssueCount > 0
                                ? ' · '
                                : ''}
                              {repo.signals.openIssueCount > 0
                                ? `이슈 ${repo.signals.openIssueCount}`
                                : ''}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[var(--text-tertiary)]">-</span>
                      )}
                    </td>

                    {/* 최근 커밋 */}
                    <td
                      className="tnum whitespace-nowrap px-3 py-2 text-right text-xs"
                      title={repo.lastCommitMessage || undefined}
                    >
                      <span
                        className={
                          relTime.isStale
                            ? 'text-[var(--text-tertiary)]'
                            : 'text-[var(--text-secondary)]'
                        }
                      >
                        {relTime.label}
                      </span>
                    </td>

                    {/* 다음 작업 */}
                    <td className="max-w-[240px] px-3 py-2">
                      <span
                        className="block truncate text-xs text-[var(--text-secondary)]"
                        title={repo.nextAction || repo.lastCommitMessage || undefined}
                      >
                        {repo.nextAction || (
                          <span className="text-[var(--text-tertiary)]">
                            {repo.lastCommitMessage || '-'}
                          </span>
                        )}
                      </span>
                    </td>

                    {/* 링크 및 개별 새로고침 */}
                    <td
                      className="whitespace-nowrap py-2 pl-3 pr-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <a
                          href={repo.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="GitHub 저장소 열기"
                          aria-label={`${repo.title} GitHub 저장소 열기`}
                          className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                        {repo.deployUrl && (
                          <a
                            href={repo.deployUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="배포 사이트 열기"
                            aria-label={`${repo.title} 배포 사이트 열기`}
                            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                          >
                            <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onRefreshRepo(repo)}
                          disabled={isRefreshing}
                          title="이 저장소만 새로고침"
                          aria-label={`${repo.title} 새로고침`}
                          className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                            strokeWidth={1.75}
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
