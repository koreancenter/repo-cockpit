export type StageType =
  | 'idea'
  | 'spec'
  | 'mvp'
  | 'beta'
  | 'live'
  | 'paused'
  | 'untracked';

export type PriorityType = 'P0' | 'P1' | 'P2';

export type ViewMode = 'table' | 'board' | 'timeline';

export type DocKey = 'SPEC' | 'DESIGN' | 'ROADMAP' | 'DEPLOY' | 'README';

export interface CachedDoc {
  key: DocKey;
  path: string;          // 예: "SPEC.md" 또는 "docs/SPEC.md"
  content: string;
  sha?: string;
  editUrl: string;       // GitHub 웹 편집 직링크
}

export interface RepoMeta {
  id: number;
  fullName: string;      // "owner/repo"
  name: string;
  title: string;         // Frontmatter title 또는 repo name
  description: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;

  // 활성도
  pushedAt: string;      // ISO timestamp
  lastCommitMessage: string;

  // 자동 추출 + Frontmatter 메타
  stage: StageType;
  priority: PriorityType;
  targetWindow: string;  // "2027-01" | "2027-Q1" | "Backlog"
  stack: string[];       // package.json 기반 자동 추출 태그
  infra: string[];       // Frontmatter infra
  tools: string[];       // Frontmatter tools
  deployUrl: string;
  nextAction: string;

  // 문서 및 캐시 제어
  docs: Partial<Record<DocKey, CachedDoc>>;
  metaSource?: 'project.meta.json' | 'SPEC.md' | 'fallback';
  etag?: string;
  syncedAt: string;
}

export interface SyncStatus {
  isSyncing: boolean;
  lastSyncedAt: string | null;
  rateLimitRemaining: number | null;
  rateLimitTotal: number | null;
  error: string | null;
}

export type IdeScheme = 'vscode' | 'cursor' | 'windsurf';

export interface CockpitSettings {
  pat: string;
  selectedRepos: string[]; // Allowlist ("owner/repo" 배열)
  localRootPath?: string;  // 로컬 개발 루트 경로 (예: /home/user/Developer)
  ideScheme?: IdeScheme;   // IDE URI 스킴 (기본: vscode)
  customStackMap?: Record<string, string>; // package.json 의존성 -> 표시 태그 커스텀 매핑
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  name: string;
  description: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
  pushedAt: string;
  isFork: boolean;
  archived: boolean;
}

export type SortKey = 'priority' | 'pushedAt' | 'title';

export const DOC_KEYS: DocKey[] = ['SPEC', 'DESIGN', 'ROADMAP', 'DEPLOY', 'README'];

export const STAGE_ORDER: StageType[] = [
  'idea',
  'spec',
  'mvp',
  'beta',
  'live',
  'paused',
  'untracked',
];

export const PRIORITY_ORDER: Record<PriorityType, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
};

export const STAGE_META: Record<
  StageType,
  { label: string; jewelClass: string; outlineDot?: boolean; inlay?: boolean }
> = {
  idea:      { label: '아이디어', jewelClass: 'rc-jewel-slate' },
  spec:      { label: '설계',     jewelClass: 'rc-jewel-indigo' },
  mvp:       { label: 'MVP 개발', jewelClass: 'rc-jewel-sapphire', inlay: true },
  beta:      { label: '베타',     jewelClass: 'rc-jewel-amethyst', inlay: true },
  live:      { label: '운영 중',  jewelClass: 'rc-jewel-emerald' },
  paused:    { label: '보류',     jewelClass: 'rc-jewel-amber' },
  untracked: { label: '미추적',   jewelClass: 'rc-jewel-tertiary', outlineDot: true },
};

export const PRIORITY_META: Record<
  PriorityType,
  { label: string; jewelClass: string }
> = {
  P0: { label: 'P0 집중', jewelClass: 'rc-jewel-rose' },
  P1: { label: 'P1 다음', jewelClass: 'rc-jewel-gold' },
  P2: { label: 'P2 대기', jewelClass: 'rc-jewel-slate' },
};
