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

export interface DevNote {
  fullName: string;      // "owner/repo"
  content: string;       // GitHub과 연동되지 않는 로컬 전용 마크다운 메모
  updatedAt: string;     // ISO timestamp
}

export type CiStatusType = 'success' | 'failure' | 'in_progress' | 'neutral' | 'none';

export interface RepoSignals {
  ciStatus: CiStatusType;
  ciConclusion?: string;
  ciRunUrl?: string;
  openPrCount: number;
  openIssueCount: number;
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
  stack: string[];       // package.json 및 비-Node 파일 기반 자동 추출 태그
  infra: string[];       // Frontmatter infra
  tools: string[];       // Frontmatter tools
  deployUrl: string;
  nextAction: string;
  isPublic?: boolean;    // Frontmatter / project.meta.json public: true (공개 포트폴리오 노출 여부)

  // 경량 GitHub 상태 신호 (v1.2)
  signals?: RepoSignals;

  // 문서 및 캐시 제어
  docs: Partial<Record<DocKey, CachedDoc>>;
  metaSource?: 'project.meta.json' | 'SPEC.md' | 'fallback';
  tokenProfileId?: string;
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

export interface TokenProfile {
  id: string;
  label: string;       // 예: "개인 계정", "koreancenter 조직"
  pat: string;
  login?: string;      // 확인된 GitHub 로그인명
}

export interface PublicPortfolioItem {
  fullName: string;
  name: string;
  title: string;
  description: string;
  stage: StageType;
  priority: PriorityType;
  targetWindow: string;
  stack: string[];
  infra: string[];
  tools: string[];
  deployUrl: string;
  htmlUrl: string;
  pushedAt: string;
}

export interface CockpitSettings {
  pat: string;                              // 레거시/기본 토큰 (tokenProfiles[0]과 동기화)
  tokenProfiles?: TokenProfile[];           // 다중 계정/조직 PAT 프로필 목록 (v1.2)
  repoTokenMap?: Record<string, string>;    // fullName -> tokenProfile.id 매핑 (v1.2)
  selectedRepos: string[];                  // Allowlist ("owner/repo" 배열)
  localRootPath?: string;                   // 로컬 개발 루트 경로 (예: /home/user/Developer)
  ideScheme?: IdeScheme;                    // IDE URI 스킴 (기본: vscode)
  customStackMap?: Record<string, string>;  // package.json 의존성 -> 표시 태그 커스텀 매핑
  syncSecret?: string;                      // Cloudflare D1 멀티 디바이스 동기화 키 (v2.0)
  autoCloudSync?: boolean;                  // GitHub 동기화 후 D1 자동 업로드 여부 (v2.0)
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

export const CI_STATUS_META: Record<
  CiStatusType,
  { label: string; jewelClass: string }
> = {
  success:     { label: 'CI 성공',   jewelClass: 'rc-jewel-emerald' },
  failure:     { label: 'CI 실패',   jewelClass: 'rc-jewel-rose' },
  in_progress: { label: 'CI 실행 중', jewelClass: 'rc-jewel-sapphire' },
  neutral:     { label: 'CI 중립',   jewelClass: 'rc-jewel-slate' },
  none:        { label: 'CI 없음',   jewelClass: 'rc-jewel-tertiary' },
};
