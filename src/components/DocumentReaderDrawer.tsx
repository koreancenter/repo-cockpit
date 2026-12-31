import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  ExternalLink,
  FileCode2,
  FileText,
  FolderCode,
  Globe,
  ListTree,
  Lock,
  NotebookPen,
  Pencil,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildSpecFrontmatterTemplate,
  extractMarkdownHeadings,
  formatRelativeTime,
  formatSyncClock,
  parseSpecFrontmatter,
  slugifyHeading,
} from '../lib/parsers';
import {
  CI_STATUS_META,
  DOC_KEYS,
  PRIORITY_META,
  STAGE_META,
  type DevNote,
  type DocKey,
  type IdeScheme,
  type RepoMeta,
} from '../types/cockpit';

type ReaderTabKey = DocKey | 'DEV_NOTE';

interface DocumentReaderDrawerProps {
  repo: RepoMeta | null;
  devNote?: DevNote;
  isRefreshing: boolean;
  localRootPath?: string;
  ideScheme?: IdeScheme;
  onClose: () => void;
  onRefreshRepo: (repo: RepoMeta) => void;
  onSaveDevNote: (fullName: string, content: string) => void;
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

function extractTextFromNode(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromNode).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return '';
}

function CopyablePre({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const codeText = extractTextFromNode(children).replace(/\n$/, '');
    if (!codeText) return;
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // 클립보드 권한이 없는 환경에서는 조용히 무시
    }
  };

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label="코드 복사"
        className="no-print absolute right-2 top-2 flex h-6 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-muted)] opacity-0 transition-opacity duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)] group-hover:opacity-100 focus-visible:opacity-100"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-[#56D4A8]" strokeWidth={2} />
            <span>복사됨</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" strokeWidth={1.75} />
            <span>복사</span>
          </>
        )}
      </button>
      <pre>{children}</pre>
    </div>
  );
}

function DevNotePanel({
  fullName,
  initialContent,
  updatedAt,
  markdownComponents,
  onSave,
}: {
  fullName: string;
  initialContent: string;
  updatedAt?: string;
  markdownComponents: Components;
  onSave: (fullName: string, content: string) => void;
}) {
  const [draft, setDraft] = useState(initialContent);
  const [mode, setMode] = useState<'edit' | 'preview'>(
    initialContent.trim() ? 'preview' : 'edit',
  );
  const timerRef = useRef<number | null>(null);
  const latestDraftRef = useRef(draft);
  const lastSavedRef = useRef(initialContent);

  const flushSave = (value: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (value !== lastSavedRef.current) {
      lastSavedRef.current = value;
      onSave(fullName, value);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      if (latestDraftRef.current !== lastSavedRef.current) {
        onSave(fullName, latestDraftRef.current);
      }
    };
  }, [fullName, onSave]);

  const handleChange = (value: string) => {
    setDraft(value);
    latestDraftRef.current = value;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (latestDraftRef.current !== lastSavedRef.current) {
        lastSavedRef.current = latestDraftRef.current;
        onSave(fullName, latestDraftRef.current);
      }
    }, 400);
  };

  const handleClear = () => {
    setDraft('');
    latestDraftRef.current = '';
    flushSave('');
    setMode('edit');
  };

  const savedClock = formatSyncClock(updatedAt);

  return (
    <div className="flex flex-col">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 max-w-[68ch]">
        <div className="flex h-8 items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
          <button
            type="button"
            onClick={() => setMode('edit')}
            className={`flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors duration-150 ${
              mode === 'edit'
                ? 'bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
            <span>편집</span>
          </button>
          <button
            type="button"
            onClick={() => {
              flushSave(draft);
              setMode('preview');
            }}
            className={`flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors duration-150 ${
              mode === 'preview'
                ? 'bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <Eye className="h-3 w-3" strokeWidth={1.75} />
            <span>미리보기</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-[11.5px] text-[var(--text-tertiary)]">
          <span>로컬 전용 · GitHub 미연동</span>
          {savedClock && draft.trim() && (
            <>
              <span>·</span>
              <span className="tnum text-[var(--text-muted)]">저장됨 {savedClock}</span>
            </>
          )}
          {draft.trim() && (
            <button
              type="button"
              onClick={handleClear}
              title="개발자 메모 비우기"
              className="flex h-7 items-center gap-1 rounded px-2 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
              <span>비우기</span>
            </button>
          )}
        </div>
      </div>

      {mode === 'edit' ? (
        <textarea
          aria-label="개발자 메모 마크다운 입력"
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => flushSave(draft)}
          placeholder={`# 개발자 메모\n\n- [ ] 다음 작업 아이디어나 트러블슈팅 기록\n- 마크다운(표, 체크리스트, 코드 블록)을 지원합니다.\n- 브라우저 로컬(IndexedDB)에만 자동 저장되며 GitHub에는 전송되지 않습니다.`}
          spellCheck={false}
          className="font-mono-code min-h-[420px] w-full max-w-[68ch] resize-y rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-[13px] leading-relaxed text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--border-luminous)] focus:outline-none"
        />
      ) : draft.trim() ? (
        <article className="rc-markdown">
          <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {draft}
          </Markdown>
        </article>
      ) : (
        <div className="max-w-[68ch] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-8 text-center">
          <p className="text-xs text-[var(--text-muted)]">아직 작성된 개발자 메모가 없습니다.</p>
          <button
            type="button"
            onClick={() => setMode('edit')}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-luminous)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-main)] transition-colors duration-150 hover:bg-[var(--bg-hover)]"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
            <span>메모 작성하기</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function DocumentReaderDrawer({
  repo,
  devNote,
  isRefreshing,
  localRootPath,
  ideScheme = 'vscode',
  onClose,
  onRefreshRepo,
  onSaveDevNote,
}: DocumentReaderDrawerProps) {
  const availableDocs = useMemo(() => {
    if (!repo) return [] as DocKey[];
    return DOC_KEYS.filter((key) => Boolean(repo.docs[key]));
  }, [repo]);

  const [selectedTabKey, setSelectedTabKey] = useState<ReaderTabKey | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [templateCopied, setTemplateCopied] = useState(false);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const activeTabKey = useMemo<ReaderTabKey>(() => {
    if (!repo) return 'DEV_NOTE';
    if (selectedTabKey === 'DEV_NOTE') return 'DEV_NOTE';
    if (selectedTabKey && repo.docs[selectedTabKey]) return selectedTabKey;
    return availableDocs[0] ?? 'DEV_NOTE';
  }, [repo, selectedTabKey, availableDocs]);

  const isDevNoteTab = activeTabKey === 'DEV_NOTE';
  const activeDoc =
    repo && !isDevNoteTab ? repo.docs[activeTabKey] : undefined;

  const renderedMarkdown = useMemo(() => {
    if (!activeDoc) return '';
    if (activeDoc.key === 'SPEC') {
      return parseSpecFrontmatter(activeDoc.content).body.trim() || activeDoc.content;
    }
    return activeDoc.content;
  }, [activeDoc]);

  const headings = useMemo(
    () => extractMarkdownHeadings(renderedMarkdown),
    [renderedMarkdown],
  );

  const markdownComponents = useMemo<Components>(() => {
    const idQueueByText = new Map<string, string[]>();
    for (const h of headings) {
      const key = slugifyHeading(h.text);
      const list = idQueueByText.get(key) ?? [];
      list.push(h.id);
      idQueueByText.set(key, list);
    }

    const resolveHeadingId = (children: ReactNode): string => {
      const key = slugifyHeading(extractTextFromNode(children).trim());
      const queue = idQueueByText.get(key);
      if (queue && queue.length > 0) {
        return queue.shift() ?? key;
      }
      return key || 'section';
    };

    return {
      pre: ({ children }) => <CopyablePre>{children}</CopyablePre>,
      h1: ({ children }) => <h1 id={resolveHeadingId(children)}>{children}</h1>,
      h2: ({ children }) => <h2 id={resolveHeadingId(children)}>{children}</h2>,
      h3: ({ children }) => <h3 id={resolveHeadingId(children)}>{children}</h3>,
    };
  }, [headings]);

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
  const showSpecTemplateButton =
    repo.stage === 'untracked' || repo.metaSource === 'fallback';
  const signals = repo.signals;
  const ciInfo = signals ? CI_STATUS_META[signals.ciStatus] : null;

  const handleCopySpecTemplate = async () => {
    try {
      await navigator.clipboard.writeText(buildSpecFrontmatterTemplate(repo.name));
      setTemplateCopied(true);
      setTimeout(() => setTemplateCopied(false), 1800);
    } catch {
      // 클립보드 권한이 없는 환경에서는 무시
    }
  };

  const handleJumpToHeading = (id: string) => {
    const container = scrollBodyRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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
                {signals && ciInfo && signals.ciStatus !== 'none' && (
                  <a
                    href={signals.ciRunUrl || `${repo.htmlUrl}/actions`}
                    target="_blank"
                    rel="noreferrer"
                    className={`flex items-center gap-1.5 text-xs ${ciInfo.jewelClass} hover:underline`}
                  >
                    <span className="rc-jewel-dot" />
                    <span className="rc-jewel-label">{ciInfo.label}</span>
                  </a>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-mono-code">{repo.fullName}</span>
                <span className="text-[var(--text-tertiary)]">·</span>
                <span className="tnum">최근 커밋 {relTime.label}</span>
                {signals && (signals.openPrCount > 0 || signals.openIssueCount > 0) && (
                  <>
                    <span className="text-[var(--text-tertiary)]">·</span>
                    <span className="tnum">
                      PR {signals.openPrCount} · 이슈 {signals.openIssueCount}
                    </span>
                  </>
                )}
                {repo.lastCommitMessage && (
                  <>
                    <span className="text-[var(--text-tertiary)]">·</span>
                    <span className="max-w-md truncate text-[var(--text-secondary)]">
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
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="저장소 문서 및 개발자 메모">
              {availableDocs.map((key) => {
                const active = activeTabKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedTabKey(key)}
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
              })}

              <button
                type="button"
                role="tab"
                aria-selected={isDevNoteTab}
                onClick={() => setSelectedTabKey('DEV_NOTE')}
                className={`flex h-7 items-center gap-1.5 rounded px-2.5 text-xs transition-colors duration-150 ${
                  isDevNoteTab
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-main)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <NotebookPen className="h-3 w-3" strokeWidth={1.75} />
                <span>개발자 메모</span>
                {Boolean(devNote?.content.trim()) && (
                  <span className="rc-jewel-sapphire rc-jewel-dot" />
                )}
              </button>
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
              {showSpecTemplateButton && (
                <button
                  type="button"
                  onClick={() => void handleCopySpecTemplate()}
                  title="SPEC.md 상단에 붙여넣을 YAML Frontmatter 템플릿 복사"
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                >
                  {templateCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#56D4A8]" strokeWidth={2} />
                      <span>템플릿 복사됨</span>
                    </>
                  ) : (
                    <>
                      <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>SPEC 템플릿 복사</span>
                    </>
                  )}
                </button>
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
              {(activeDoc || (isDevNoteTab && Boolean(devNote?.content.trim()))) && (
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
        <div
          ref={scrollBodyRef}
          className="flex-1 overflow-y-auto px-8 py-6 print:overflow-visible print:px-0"
        >
          {isDevNoteTab ? (
            <DevNotePanel
              key={repo.fullName}
              fullName={repo.fullName}
              initialContent={devNote?.content ?? ''}
              updatedAt={devNote?.updatedAt}
              markdownComponents={markdownComponents}
              onSave={onSaveDevNote}
            />
          ) : activeDoc ? (
            <>
              <div className="no-print mb-4 flex items-center justify-between gap-2">
                <span className="font-mono-code text-[11.5px] text-[var(--text-tertiary)]">
                  {activeDoc.path}
                </span>

                {headings.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => setTocOpen((v) => !v)}
                    aria-expanded={tocOpen}
                    className="flex h-7 items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                  >
                    <ListTree className="h-3 w-3" strokeWidth={1.75} />
                    <span className="tnum">목차 ({headings.length})</span>
                    {tocOpen ? (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
                    ) : (
                      <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
                    )}
                  </button>
                )}
              </div>

              {tocOpen && headings.length >= 3 && (
                <nav
                  aria-label="문서 목차"
                  className="no-print mb-5 max-w-[68ch] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
                >
                  <ul className="space-y-1 text-xs">
                    {headings.map((h) => (
                      <li
                        key={h.id}
                        style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                      >
                        <button
                          type="button"
                          onClick={() => handleJumpToHeading(h.id)}
                          className="block w-full truncate py-0.5 text-left text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-main)]"
                        >
                          {h.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}

              <article className="rc-markdown">
                <Markdown
                  key={`${repo.fullName}:${activeDoc.key}`}
                  remarkPlugins={[remarkGfm]}
                  components={markdownComponents}
                >
                  {renderedMarkdown}
                </Markdown>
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
