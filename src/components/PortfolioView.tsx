import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, FolderGit2, Globe, Loader2 } from 'lucide-react';
import { fetchPublicPortfolio } from '../lib/cloudSync';
import { formatRelativeTime } from '../lib/parsers';
import { STAGE_META, type PublicPortfolioItem } from '../types/cockpit';

interface PortfolioViewProps {
  onBackToCockpit?: () => void;
}

export function PortfolioView({ onBackToCockpit }: PortfolioViewProps) {
  const [items, setItems] = useState<PublicPortfolioItem[]>([]);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicPortfolio()
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setConfigured(res.configured);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '포트폴리오를 불러오지 못했습니다.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-main)]">
      {/* 상단 헤더 */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4">
        <div className="flex items-center gap-2.5">
          <FolderGit2 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
          <span className="text-sm font-semibold tracking-tight">Repo Cockpit</span>
          <span className="text-[var(--text-tertiary)]">/</span>
          <span className="text-xs text-[var(--text-muted)]">공개 포트폴리오</span>
        </div>

        <a
          href="/"
          onClick={(e) => {
            if (onBackToCockpit) {
              e.preventDefault();
              onBackToCockpit();
            }
          }}
          className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>조종석으로 돌아가기</span>
        </a>
      </header>

      {/* 본문 */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <div className="border-b border-[var(--border-hairline)] pb-6">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="rc-jewel-emerald rc-jewel-dot" />
            <span>읽기 전용 공개 뷰</span>
          </div>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-main)]">
            진행 중 · 운영 중인 공개 프로젝트
          </h1>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            <span className="font-mono-code text-[var(--text-main)]">public: true</span>로 지정된 프로젝트만 표시하며, 비공개 저장소는 소스 링크와 내부 메모 없이 앱 정보만 공개합니다.
          </p>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            <span>공개 프로젝트 목록 불러오는 중...</span>
          </div>
        ) : error ? (
          <div className="mt-8 rc-jewel-rose rc-jewel-inlay rounded-r-md bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-main)]">
            {error}
          </div>
        ) : items.length === 0 ? (
          <section className="mt-10 max-w-md border-t border-[var(--border-hairline)] pt-5">
            <h2 className="text-sm font-medium text-[var(--text-main)]">
              아직 공개된 프로젝트가 없습니다
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {configured
                ? '공개할 저장소의 SPEC.md Frontmatter 또는 project.meta.json에 public: true를 추가한 뒤 클라우드 동기화를 실행하면 이 페이지에 표시됩니다.'
                : 'Cloudflare D1 데이터베이스(DB 바인딩)가 아직 연결되지 않았습니다. docs/DEPLOY.md 안내에 따라 D1 바인딩과 SYNC_SECRET을 설정해 주세요.'}
            </p>
          </section>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((item) => {
              const stageInfo = STAGE_META[item.stage] ?? STAGE_META.untracked;
              const rel = formatRelativeTime(item.pushedAt);
              const tags = Array.from(new Set([...item.stack, ...item.infra])).slice(0, 5);

              return (
                <article
                  key={item.fullName}
                  className={`flex flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 ${
                    stageInfo.inlay ? `${stageInfo.jewelClass} rc-jewel-inlay` : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-[var(--text-main)]">
                          {item.title}
                        </h2>
                        <p className="font-mono-code mt-0.5 truncate text-[11px] text-[var(--text-tertiary)]">
                          {item.fullName}
                        </p>
                      </div>

                      <span className={`flex shrink-0 items-center gap-1.5 text-xs ${stageInfo.jewelClass}`}>
                        <span
                          className={
                            stageInfo.outlineDot ? 'rc-jewel-dot-outline' : 'rc-jewel-dot'
                          }
                        />
                        <span className="rc-jewel-label">{stageInfo.label}</span>
                      </span>
                    </div>

                    {item.description && (
                      <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.description}
                      </p>
                    )}

                    {tags.length > 0 && (
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="font-mono-code inline-flex h-6 items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-xs">
                    <div className="tnum flex items-center gap-2 text-[11.5px] text-[var(--text-tertiary)]">
                      <span className="font-mono-code">{item.targetWindow}</span>
                      <span>·</span>
                      <span>최근 업데이트 {rel.label}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {item.htmlUrl && (
                        <a
                          href={item.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-7 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11.5px] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-luminous)] hover:text-[var(--text-main)]"
                        >
                          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                          <span>GitHub</span>
                        </a>
                      )}
                      {item.deployUrl && (
                        <a
                          href={item.deployUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-7 items-center gap-1 rounded bg-[var(--btn-primary-bg)] px-2.5 text-[11.5px] font-medium text-[var(--btn-primary-fg)] transition-opacity duration-150 hover:opacity-90"
                        >
                          <Globe className="h-3 w-3" strokeWidth={1.75} />
                          <span>사이트 열기</span>
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
