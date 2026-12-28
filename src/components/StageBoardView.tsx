import { AlertTriangle, Lock } from 'lucide-react';
import { formatRelativeTime } from '../lib/parsers';
import {
  PRIORITY_META,
  STAGE_META,
  type RepoMeta,
  type StageType,
} from '../types/cockpit';

interface StageBoardViewProps {
  repos: RepoMeta[];
  selectedRepoFullName: string | null;
  onSelectRepo: (repo: RepoMeta) => void;
}

const CORE_COLUMNS: StageType[] = ['idea', 'spec', 'mvp', 'beta', 'live', 'paused'];

export function StageBoardView({
  repos,
  selectedRepoFullName,
  onSelectRepo,
}: StageBoardViewProps) {
  const mvpCount = repos.filter((r) => r.stage === 'mvp').length;
  const p0Count = repos.filter((r) => r.priority === 'P0').length;
  const showWipWarning = mvpCount >= 3 || p0Count >= 3;

  const hasUntracked = repos.some((r) => r.stage === 'untracked');
  const columns: StageType[] = hasUntracked ? [...CORE_COLUMNS, 'untracked'] : CORE_COLUMNS;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* WIP 경고 배너 (MVP 또는 P0 3개 이상) */}
      {showWipWarning && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2">
          <div className="rc-jewel-gold rc-jewel-inlay flex items-center gap-2.5 bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
            <AlertTriangle
              className="rc-jewel-label h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
            />
            <span className="text-[var(--text-secondary)]">
              동시 진행 주의: 현재{' '}
              <strong className="tnum font-medium text-[var(--text-main)]">
                MVP 개발 {mvpCount}개 · P0 집중 {p0Count}개
              </strong>
              가 병렬 진행 중입니다. 핵심 프로젝트에 집중하는 것을 권장합니다.
            </span>
          </div>
        </div>
      )}

      {/* 단계별 컬럼 보드 */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-4">
        <div className="flex h-full min-w-max gap-3">
          {columns.map((stage) => {
            const stageInfo = STAGE_META[stage];
            const items = repos.filter((r) => r.stage === stage);

            return (
              <section
                key={stage}
                className="flex h-full w-72 shrink-0 flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              >
                {/* 컬럼 헤더 */}
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2.5">
                  <div className={`flex items-center gap-2 text-xs font-medium ${stageInfo.jewelClass}`}>
                    <span
                      className={
                        stageInfo.outlineDot ? 'rc-jewel-dot-outline' : 'rc-jewel-dot'
                      }
                    />
                    <span className="text-[var(--text-main)]">{stageInfo.label}</span>
                  </div>
                  <span className="tnum text-[11.5px] text-[var(--text-tertiary)]">
                    {items.length}
                  </span>
                </div>

                {/* 카드 목록 */}
                <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
                  {items.length === 0 ? (
                    <div className="py-6 text-center text-[11.5px] text-[var(--text-tertiary)]">
                      항목 없음
                    </div>
                  ) : (
                    items.map((repo) => {
                      const priorityInfo = PRIORITY_META[repo.priority];
                      const rel = formatRelativeTime(repo.pushedAt);
                      const isSelected = selectedRepoFullName === repo.fullName;

                      return (
                        <button
                          key={repo.fullName}
                          type="button"
                          onClick={() => onSelectRepo(repo)}
                          className={`block w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-left transition-colors duration-150 hover:border-[var(--border-luminous)] hover:bg-[var(--bg-hover)] ${
                            stageInfo.inlay ? `${stageInfo.jewelClass} rc-jewel-inlay` : ''
                          } ${isSelected ? 'border-[var(--border-luminous)] bg-[var(--bg-active)]' : ''}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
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
                            <span
                              className={`tnum shrink-0 text-[11.5px] font-medium ${priorityInfo.jewelClass} rc-jewel-label`}
                            >
                              {repo.priority}
                            </span>
                          </div>

                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {repo.nextAction || repo.description || '등록된 다음 작업이 없습니다.'}
                          </p>

                          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono-code tnum text-[var(--text-muted)]">
                              {repo.targetWindow || 'Backlog'}
                            </span>
                            <span
                              className={`tnum ${
                                rel.isStale
                                  ? 'text-[var(--text-tertiary)]'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {rel.label}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
