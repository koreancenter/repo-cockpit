import { CalendarRange, Lock } from 'lucide-react';
import { formatRelativeTime } from '../lib/parsers';
import { PRIORITY_META, STAGE_META, type RepoMeta } from '../types/cockpit';

interface TimelineViewProps {
  repos: RepoMeta[];
  selectedRepoFullName: string | null;
  onSelectRepo: (repo: RepoMeta) => void;
}

function compareTargetWindows(a: string, b: string): number {
  const isBacklogA = a.toLowerCase() === 'backlog';
  const isBacklogB = b.toLowerCase() === 'backlog';
  if (isBacklogA && isBacklogB) return 0;
  if (isBacklogA) return 1;
  if (isBacklogB) return -1;
  return a.localeCompare(b, undefined, { numeric: true });
}

export function TimelineView({
  repos,
  selectedRepoFullName,
  onSelectRepo,
}: TimelineViewProps) {
  const groups = new Map<string, RepoMeta[]>();
  for (const repo of repos) {
    const key = repo.targetWindow?.trim() || 'Backlog';
    const list = groups.get(key) ?? [];
    list.push(repo);
    groups.set(key, list);
  }

  const sortedKeys = Array.from(groups.keys()).sort(compareTargetWindows);

  if (repos.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-xs text-[var(--text-tertiary)]">
        표시할 프로젝트 일정이 없습니다.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-5xl space-y-6">
        {sortedKeys.map((windowKey) => {
          const items = groups.get(windowKey) ?? [];
          const isBacklog = windowKey.toLowerCase() === 'backlog';
          const isOverlapping = !isBacklog && items.length >= 3;

          return (
            <section key={windowKey} className="border-t border-[var(--border-hairline)] pt-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <CalendarRange
                    className="h-4 w-4 text-[var(--text-muted)]"
                    strokeWidth={1.75}
                  />
                  <h2 className="font-mono-code tnum text-sm font-semibold text-[var(--text-main)]">
                    {windowKey}
                  </h2>
                  <span className="tnum text-xs text-[var(--text-tertiary)]">
                    {items.length}개 앱
                  </span>
                </div>

                {isOverlapping && (
                  <span className="rc-jewel-gold rc-jewel-label text-xs">
                    일정 집중 구간 ({items.length}개 동시 예정)
                  </span>
                )}
              </div>

              <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {items.map((repo) => {
                  const stageInfo = STAGE_META[repo.stage];
                  const priorityInfo = PRIORITY_META[repo.priority];
                  const rel = formatRelativeTime(repo.pushedAt);
                  const isSelected = selectedRepoFullName === repo.fullName;

                  return (
                    <button
                      key={repo.fullName}
                      type="button"
                      onClick={() => onSelectRepo(repo)}
                      className={`flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] ${
                        isSelected ? 'bg-[var(--bg-active)]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <span
                          className={`tnum w-14 shrink-0 text-xs font-medium ${priorityInfo.jewelClass} rc-jewel-label`}
                        >
                          {priorityInfo.label}
                        </span>

                        <div className={`flex w-24 shrink-0 items-center gap-2 text-xs ${stageInfo.jewelClass}`}>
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

                        <div className="min-w-0">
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
                          <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                            {repo.nextAction || repo.description || repo.lastCommitMessage || '-'}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        {repo.stack.slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="font-mono-code hidden h-6 items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 text-[11px] text-[var(--text-muted)] sm:inline-flex"
                          >
                            {tag}
                          </span>
                        ))}
                        <span
                          className={`tnum w-16 text-right text-xs ${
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
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
