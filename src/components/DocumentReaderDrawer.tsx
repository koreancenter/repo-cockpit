import { useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ExternalLink,
  FileText,
  FolderCode,
  Globe,
  Lock,
  Pencil,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { formatRelativeTime, parseSpecFrontmatter } from '../lib/parsers';
import {
  DOC_KEYS,
  PRIORITY_META,
  STAGE_META,
  type DocKey,
  type IdeScheme,
  type RepoMeta,
} from '../types/cockpit';

interface DocumentReaderDrawerProps {
  repo: RepoMeta | null;
  isRefreshing: boolean;
  localRootPath?: string;
  ideScheme?: IdeScheme;
  onClose: () => void;
  onRefreshRepo: (repo: RepoMeta) => void;
}

function buildIdeUrl(
  scheme: IdeScheme,
  localRootPath: string,
  repoName: string,
): string {
  const normalized = localRootPath.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const prefix = normalized.startsWith('/') ? normalized : `/${normalized}`;
  return `${scheme}://file${prefix}/${encodeURIComponent(repoName)}`;
}

export function DocumentReaderDrawer({
  repo,
  isRefreshing,
  localRootPath,
  ideScheme = 'vscode',
  onClose,
  onRefreshRepo,
}: DocumentReaderDrawerProps) {
  const availableDocs = useMemo(() => {
    if (!repo) return [] as DocKey[];
    return DOC_KEYS.filter((key) => Boolean(repo.docs[key]));
  }, [repo]);

  const [selectedDocKey, setSelectedDocKey] = useState<DocKey | null>(null);

  const activeDocKey = useMemo<DocKey | null>(() => {
    if (!repo) return null;
    if (selectedDocKey && repo.docs[selectedDocKey]) return selectedDocKey;
    return availableDocs[0] ?? null;
  }, [repo, selectedDocKey, availableDocs]);

  const activeDoc = repo && activeDocKey ? repo.docs[activeDocKey] : undefined;

  const renderedMarkdown = useMemo(() => {
    if (!activeDoc) return '';
    if (activeDoc.key === 'SPEC') {
      return parseSpecFrontmatter(activeDoc.content).body.trim() || activeDoc.content;
    }
    return activeDoc.content;
  }, [activeDoc]);

  useEffect(() => {
    if (!repo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [repo, onClose]);

  if (!repo) return null;

  const stageInfo = STAGE_META[repo.stage];
  const priorityInfo = PRIORITY_META[repo.priority];
  const relTime = formatRelativeTime(repo.pushedAt);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 print:static print:bg-transparent"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${repo.title} 문서 리더`}
    >
      <aside className="rc-print-surface flex h-dvh w-full max-w-[min(820px,65vw)] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-reader)] max-md:max-w-full">
        {/* 상단 메타 요약 및 액션 바 */}
        <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-4 print:bg-white print:px-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-base font-semibold tracking-tight text-[var(--text-main)] print:text-black">
                  {repo.title}
                </h2>
                {repo.isPrivate && (
                  <Lock className="h-3.5 w-3.5 text-[var(--text-tertiary)]" strokeWidth={1.75} />
                )}
                <span className={`flex items-center gap-1.5 text-xs ${stageInfo.jewelClass}`}>
                  <span
                    className={
                      stageInfo.outlineDot ? 'rc-jewel-dot-outline' : 'rc-jewel-dot'
                    }
                  />
                  <span className="rc-jewel-label">{stageInfo.label}</span>
                </span>
                <span
                  className={`tnum text-xs font-medium ${priorityInfo.jewelClass} rc-jewel-label`}
                >
                  {priorityInfo.label}
                </span>
                <span className="font-mono-code tnum text-xs text-[var(--text-muted)]">
                  {repo.targetWindow || 'Backlog'}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-mono-code">{repo.fullName}</span>
                <span className="text-[var(--text-tertiary)]">·</span>
                <span className="tnum">최근 커밋 {relTime.label}</span>
                {repo.lastCommitMessage && (
                  <>
                    <span className="text-[var(--text-tertiary)]">·</span>
                    <span className="truncate max-w-md text-[var(--text-secondary)]">
                      {repo.lastCommitMessage}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="문서 리더 닫기"
              className="no-print flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          {repo.nextAction && (
            <div className="mt-3 border-t border-[var(--border-hairline)] pt-2.5 text-xs">
              <span className="mr-2 text-[var(--text-tertiary)]">다음 작업</span>
              <span className="text-[var(--text-secondary)]">{repo.nextAction}</span>
            </div>
          )}

          {/* 스택 / 인프라 / 툴 태그 */}
          {(repo.stack.length > 0 || repo.infra.length > 0 || repo.tools.length > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {Array.from(new Set([...repo.stack, ...repo.infra])).map((item) => (
                <span
                  key={`s-${item}`}
                  className="font-mono-code inline-flex h-6 items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-secondary)]"
                >
                  {item}
                </span>
              ))}
              {repo.tools.map((tool) => (
                <span
                  key={`t-${tool}`}
                  className="inline-flex h-6 items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-muted)]"
                >
                  {tool}
                </span>
              ))}
            </div>
          )}

          {/* 문서 탭 + 행동 단절 해소 액션 바 */}
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
            <div className="flex items-center gap-1" role="tablist" aria-label="저장소 문서">
              {availableDocs.length === 0 ? (
                <span className="text-xs text-[var(--text-tertiary)]">
                  수집된 마크다운 문서가 없습니다
                </span>
              ) : (
                availableDocs.map((key) => {
                  const active = activeDocKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedDocKey(key)}
                      className={`font-mono-code flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]'
                      }`}
                    >
                      <FileText className="h-3 w-3" strokeWidth={1.75} />
                      <span>{key}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeDoc && (
                <a
                  href={activeDoc.editUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity duration-150 hover:opacity-90"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>GitHub에서 수정</span>
                </a>
              )}
              <a
                href={repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>저장소</span>
              </a>
              {repo.deployUrl && (
                <a
                  href={repo.deployUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>배포 사이트</span>
                </a>
              )}
              {localRootPath?.trim() && (
                <a
                  href={buildIdeUrl(ideScheme, localRootPath, repo.name)}
                  title={`${localRootPath.replace(/\/+$/, '')}/${repo.name} 열기`}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <FolderCode className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>IDE에서 열기</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onRefreshRepo(repo)}
                disabled={isRefreshing}
                title="이 저장소 새로고침"
                aria-label="이 저장소 새로고침"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)] disabled:opacity-40"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
              </button>
              {activeDoc && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  title="문서 인쇄"
                  aria-label="문서 인쇄"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 마크다운 본문 캔버스 */}
        <div className="flex-1 overflow-y-auto px-8 py-6 print:overflow-visible print:px-0">
          {activeDoc ? (
            <>
              <div className="no-print mb-4 font-mono-code text-[11.5px] text-[var(--text-tertiary)]">
                {activeDoc.path}
              </div>
              <article className="rc-markdown">
                <Markdown remarkPlugins={[remarkGfm]}>{renderedMarkdown}</Markdown>
              </article>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                표시할 마크다운 문서가 없습니다
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-tertiary)]">
                저장소 루트 또는 <span className="font-mono-code">/docs</span> 폴더에{' '}
                <span className="font-mono-code">SPEC.md</span>,{' '}
                <span className="font-mono-code">DESIGN.md</span>,{' '}
                <span className="font-mono-code">ROADMAP.md</span>,{' '}
                <span className="font-mono-code">README.md</span>를 추가해 보세요.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
