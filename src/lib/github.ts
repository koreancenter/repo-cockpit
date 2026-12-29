import type {
  CachedDoc,
  CiStatusType,
  DocKey,
  GitHubRepoSummary,
  RepoMeta,
  RepoSignals,
} from '../types/cockpit';
import {
  decodeBase64Utf8,
  extractStackFromPackageJson,
  extractStackFromTree,
  parseSpecFrontmatter,
  resolveRepoMetadata,
} from './parsers';

const GITHUB_API = 'https://api.github.com';

export interface RateLimitInfo {
  remaining: number | null;
  total: number | null;
}

interface GitHubApiRepo {
  id: number;
  full_name: string;
  name: string;
  description: string | null;
  private: boolean;
  default_branch: string;
  html_url: string;
  pushed_at: string | null;
  open_issues_count?: number;
  fork: boolean;
  archived: boolean;
}

interface GitHubWorkflowRun {
  status?: string;
  conclusion?: string | null;
  html_url?: string;
}

function mapWorkflowRunToCiStatus(run?: GitHubWorkflowRun): {
  ciStatus: CiStatusType;
  ciConclusion?: string;
  ciRunUrl?: string;
} {
  if (!run) return { ciStatus: 'none' };
  if (run.status && run.status !== 'completed') {
    return { ciStatus: 'in_progress', ciConclusion: run.status, ciRunUrl: run.html_url };
  }
  const c = run.conclusion ?? '';
  if (c === 'success') return { ciStatus: 'success', ciConclusion: c, ciRunUrl: run.html_url };
  if (c === 'failure' || c === 'timed_out' || c === 'action_required') {
    return { ciStatus: 'failure', ciConclusion: c, ciRunUrl: run.html_url };
  }
  if (c) return { ciStatus: 'neutral', ciConclusion: c, ciRunUrl: run.html_url };
  return { ciStatus: 'none', ciRunUrl: run.html_url };
}

interface GitHubTreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  sha: string;
}

interface GitHubContentResponse {
  content?: string;
  encoding?: string;
  sha?: string;
  path?: string;
}

function readRateLimit(headers: Headers): RateLimitInfo {
  const rem = headers.get('x-ratelimit-remaining');
  const lim = headers.get('x-ratelimit-limit');
  return {
    remaining: rem !== null ? Number(rem) : null,
    total: lim !== null ? Number(lim) : null,
  };
}

function buildHeaders(pat: string, etag?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${pat.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (etag) {
    headers['If-None-Match'] = etag;
  }
  return headers;
}

async function githubFetch(
  path: string,
  pat: string,
  etag?: string,
): Promise<{ response: Response; rateLimit: RateLimitInfo }> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    headers: buildHeaders(pat, etag),
  });
  const rateLimit = readRateLimit(response.headers);
  return { response, rateLimit };
}

/**
 * PAT 유효성을 검증하고 접근 가능한 저장소 목록을 조회합니다.
 */
export async function fetchUserRepos(pat: string): Promise<{
  login: string;
  repos: GitHubRepoSummary[];
  rateLimit: RateLimitInfo;
}> {
  const userRes = await githubFetch('/user', pat);
  if (userRes.response.status === 401) {
    throw new Error('GitHub 토큰 인증에 실패했습니다. 토큰 값과 만료 여부를 확인하세요.');
  }
  if (!userRes.response.ok) {
    throw new Error(`GitHub 계정 확인 실패 (HTTP ${userRes.response.status})`);
  }
  const userData = (await userRes.response.json()) as { login: string };

  const allRepos: GitHubRepoSummary[] = [];
  let latestRateLimit = userRes.rateLimit;

  for (let page = 1; page <= 3; page += 1) {
    const { response, rateLimit } = await githubFetch(
      `/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`,
      pat,
    );
    latestRateLimit = rateLimit;

    if (!response.ok) {
      throw new Error(`저장소 목록 조회 실패 (HTTP ${response.status})`);
    }
    const batch = (await response.json()) as GitHubApiRepo[];
    for (const r of batch) {
      allRepos.push({
        id: r.id,
        fullName: r.full_name,
        name: r.name,
        description: r.description ?? '',
        isPrivate: r.private,
        defaultBranch: r.default_branch,
        htmlUrl: r.html_url,
        pushedAt: r.pushed_at ?? '',
        isFork: r.fork,
        archived: r.archived,
      });
    }
    if (batch.length < 100) break;
  }

  return {
    login: userData.login,
    repos: allRepos,
    rateLimit: latestRateLimit,
  };
}

const TARGET_DOC_FILENAMES: Record<DocKey, string> = {
  SPEC: 'spec.md',
  DESIGN: 'design.md',
  ROADMAP: 'roadmap.md',
  DEPLOY: 'deploy.md',
  README: 'readme.md',
};

function discoverTargetPaths(tree: GitHubTreeEntry[]): {
  packageJsonPath: string | null;
  projectMetaPath: string | null;
  docPaths: Partial<Record<DocKey, string>>;
} {
  let packageJsonPath: string | null = null;
  let projectMetaPath: string | null = null;
  const docPaths: Partial<Record<DocKey, string>> = {};

  const blobs = tree.filter((entry) => entry.type === 'blob');

  for (const entry of blobs) {
    const lower = entry.path.toLowerCase();
    if (lower === 'package.json') {
      packageJsonPath = entry.path;
    }

    const isRoot = !lower.includes('/');
    const isDocs = lower.startsWith('docs/') && lower.split('/').length === 2;
    if (!isRoot && !isDocs) continue;

    const fileName = isRoot ? lower : lower.slice('docs/'.length);

    if (fileName === 'project.meta.json') {
      if (!projectMetaPath || isRoot) {
        projectMetaPath = entry.path;
      }
    }

    for (const key of Object.keys(TARGET_DOC_FILENAMES) as DocKey[]) {
      if (fileName === TARGET_DOC_FILENAMES[key]) {
        // 루트 경로를 /docs 경로보다 우선
        if (!docPaths[key] || isRoot) {
          docPaths[key] = entry.path;
        }
      }
    }
  }

  return { packageJsonPath, projectMetaPath, docPaths };
}

async function fetchFileContent(
  pat: string,
  fullName: string,
  branch: string,
  filePath: string,
): Promise<{ content: string; sha?: string; rateLimit: RateLimitInfo } | null> {
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const { response, rateLimit } = await githubFetch(
    `/repos/${fullName}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    pat,
  );
  if (!response.ok) return null;
  const data = (await response.json()) as GitHubContentResponse;
  if (!data.content) return null;
  const content =
    data.encoding === 'base64' ? decodeBase64Utf8(data.content) : data.content;
  return { content, sha: data.sha, rateLimit };
}

/**
 * 단일 저장소의 메타데이터, 최신 커밋, package.json, 설계 문서를 동기화합니다.
 * ETag / If-None-Match를 활용해 변경이 없으면 304로 빠르게 반환합니다.
 */
export async function syncSingleRepo(
  pat: string,
  fullName: string,
  existing?: RepoMeta,
  customStackMap?: Record<string, string>,
  tokenProfileId?: string,
): Promise<{ repo: RepoMeta; rateLimit: RateLimitInfo }> {
  const nowIso = new Date().toISOString();
  const repoRes = await githubFetch(`/repos/${fullName}`, pat, existing?.etag);
  let latestRateLimit = repoRes.rateLimit;

  if (
    repoRes.response.status === 304 &&
    existing &&
    existing.signals &&
    existing.isPublic !== undefined
  ) {
    const reparsedPublic =
      existing.metaSource === 'SPEC.md' && existing.docs.SPEC?.content
        ? Boolean(parseSpecFrontmatter(existing.docs.SPEC.content).meta.isPublic)
        : existing.isPublic;
    return {
      repo: {
        ...existing,
        isPublic: reparsedPublic,
        tokenProfileId: tokenProfileId ?? existing.tokenProfileId,
        syncedAt: nowIso,
      },
      rateLimit: latestRateLimit,
    };
  }

  // 304이지만 아직 v1.2 signals가 없는 레거시 캐시라면 ETag 없이 1회 재조회
  const effectiveRepoRes =
    repoRes.response.status === 304
      ? await githubFetch(`/repos/${fullName}`, pat)
      : repoRes;
  if (effectiveRepoRes.rateLimit.remaining !== null) {
    latestRateLimit = effectiveRepoRes.rateLimit;
  }

  if (!effectiveRepoRes.response.ok) {
    throw new Error(`${fullName} 조회 실패 (HTTP ${effectiveRepoRes.response.status})`);
  }

  const repoData = (await effectiveRepoRes.response.json()) as GitHubApiRepo;
  const etag = effectiveRepoRes.response.headers.get('etag') ?? undefined;
  const branch = repoData.default_branch || 'main';

  // 최신 커밋 1건, Git Trees API, 최근 CI 실행, 열린 PR 목록 병렬 요청
  const [commitsRes, treeRes, actionsRes, pullsRes] = await Promise.all([
    githubFetch(
      `/repos/${fullName}/commits?sha=${encodeURIComponent(branch)}&per_page=1`,
      pat,
    ),
    githubFetch(
      `/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      pat,
    ),
    githubFetch(
      `/repos/${fullName}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=1`,
      pat,
    ).catch(() => null),
    githubFetch(`/repos/${fullName}/pulls?state=open&per_page=100`, pat).catch(() => null),
  ]);

  latestRateLimit = treeRes.rateLimit.remaining !== null ? treeRes.rateLimit : commitsRes.rateLimit;

  let lastCommitMessage = '';
  let lastCommitDate = repoData.pushed_at ?? '';
  if (commitsRes.response.ok) {
    const commits = (await commitsRes.response.json()) as Array<{
      commit?: { message?: string; committer?: { date?: string }; author?: { date?: string } };
    }>;
    const first = commits[0]?.commit;
    if (first?.message) {
      lastCommitMessage = first.message.split('\n')[0].trim();
    }
    if (first?.committer?.date || first?.author?.date) {
      lastCommitDate = first.committer?.date ?? first.author?.date ?? lastCommitDate;
    }
  }

  let ciInfo: { ciStatus: CiStatusType; ciConclusion?: string; ciRunUrl?: string } = {
    ciStatus: 'none',
  };
  if (actionsRes?.response.ok) {
    const actionsJson = (await actionsRes.response.json()) as {
      workflow_runs?: GitHubWorkflowRun[];
    };
    ciInfo = mapWorkflowRunToCiStatus(actionsJson.workflow_runs?.[0]);
    if (actionsRes.rateLimit.remaining !== null) latestRateLimit = actionsRes.rateLimit;
  }

  let openPrCount = 0;
  if (pullsRes?.response.ok) {
    const pulls = (await pullsRes.response.json()) as unknown[];
    openPrCount = Array.isArray(pulls) ? pulls.length : 0;
    if (pullsRes.rateLimit.remaining !== null) latestRateLimit = pullsRes.rateLimit;
  }
  const totalOpen = repoData.open_issues_count ?? 0;
  const openIssueCount = Math.max(0, totalOpen - openPrCount);

  const signals: RepoSignals = {
    ciStatus: ciInfo.ciStatus,
    ciConclusion: ciInfo.ciConclusion,
    ciRunUrl: ciInfo.ciRunUrl,
    openPrCount,
    openIssueCount,
  };

  let packageJsonPath: string | null = null;
  let projectMetaPath: string | null = null;
  let docPaths: Partial<Record<DocKey, string>> = {};
  let treeBlobPaths: string[] = [];

  if (treeRes.response.ok) {
    const treeJson = (await treeRes.response.json()) as { tree?: GitHubTreeEntry[] };
    const entries = treeJson.tree ?? [];
    treeBlobPaths = entries.filter((e) => e.type === 'blob').map((e) => e.path);
    const discovered = discoverTargetPaths(entries);
    packageJsonPath = discovered.packageJsonPath;
    projectMetaPath = discovered.projectMetaPath;
    docPaths = discovered.docPaths;
  }

  // 발견된 파일들(package.json + project.meta.json + 문서)을 병렬로 조회
  const docEntries = Object.entries(docPaths) as Array<[DocKey, string]>;
  const [pkgResult, metaJsonResult, ...docResults] = await Promise.all([
    packageJsonPath ? fetchFileContent(pat, fullName, branch, packageJsonPath) : Promise.resolve(null),
    projectMetaPath ? fetchFileContent(pat, fullName, branch, projectMetaPath) : Promise.resolve(null),
    ...docEntries.map(async ([key, path]) => {
      const res = await fetchFileContent(pat, fullName, branch, path);
      return { key, path, res };
    }),
  ]);

  if (pkgResult?.rateLimit.remaining !== null && pkgResult?.rateLimit) {
    latestRateLimit = pkgResult.rateLimit;
  }
  if (metaJsonResult?.rateLimit.remaining !== null && metaJsonResult?.rateLimit) {
    latestRateLimit = metaJsonResult.rateLimit;
  }

  const docs: Partial<Record<DocKey, CachedDoc>> = {};
  for (const item of docResults) {
    if (item.res) {
      if (item.res.rateLimit.remaining !== null) {
        latestRateLimit = item.res.rateLimit;
      }
      docs[item.key] = {
        key: item.key,
        path: item.path,
        content: item.res.content,
        sha: item.res.sha,
        editUrl: `${repoData.html_url}/edit/${encodeURIComponent(branch)}/${item.path}`,
      };
    }
  }

  const stack = Array.from(
    new Set([
      ...extractStackFromPackageJson(pkgResult?.content, customStackMap),
      ...extractStackFromTree(treeBlobPaths),
    ]),
  );
  const { meta: resolvedMeta, metaSource } = resolveRepoMetadata(
    metaJsonResult?.content,
    docs.SPEC?.content,
  );

  const repoMeta: RepoMeta = {
    id: repoData.id,
    fullName: repoData.full_name,
    name: repoData.name,
    title: resolvedMeta.title ?? repoData.name,
    description: repoData.description ?? '',
    isPrivate: repoData.private,
    defaultBranch: branch,
    htmlUrl: repoData.html_url,
    pushedAt: lastCommitDate || repoData.pushed_at || nowIso,
    lastCommitMessage,
    stage: resolvedMeta.stage,
    priority: resolvedMeta.priority,
    targetWindow: resolvedMeta.targetWindow,
    stack,
    infra: resolvedMeta.infra,
    tools: resolvedMeta.tools,
    deployUrl: resolvedMeta.deployUrl,
    nextAction: resolvedMeta.nextAction,
    isPublic: Boolean(resolvedMeta.isPublic),
    signals,
    docs,
    metaSource,
    tokenProfileId,
    etag,
    syncedAt: nowIso,
  };

  return { repo: repoMeta, rateLimit: latestRateLimit };
}

/**
 * 선택된 저장소 목록(Allowlist)을 제한된 동시성으로 일괄 동기화합니다.
 * 다중 계정/조직 토큰 프로필이 있으면 저장소별 매핑 토큰을 사용합니다.
 */
export async function syncSelectedRepos(
  resolvePat: (fullName: string) => { pat: string; profileId?: string },
  selectedRepos: string[],
  existingMap: Map<string, RepoMeta>,
  customStackMap?: Record<string, string>,
): Promise<{
  repos: RepoMeta[];
  errors: string[];
  rateLimit: RateLimitInfo;
}> {
  const results: RepoMeta[] = [];
  const errors: string[] = [];
  let latestRateLimit: RateLimitInfo = { remaining: null, total: null };

  const queue = [...selectedRepos];
  const concurrency = 3;

  async function worker() {
    while (queue.length > 0) {
      const fullName = queue.shift();
      if (!fullName) break;
      const { pat, profileId } = resolvePat(fullName);
      if (!pat.trim()) {
        errors.push(`${fullName}: 연결된 GitHub 토큰이 없습니다.`);
        continue;
      }
      try {
        const { repo, rateLimit } = await syncSingleRepo(
          pat,
          fullName,
          existingMap.get(fullName),
          customStackMap,
          profileId,
        );
        results.push(repo);
        if (rateLimit.remaining !== null) {
          latestRateLimit = rateLimit;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : `${fullName} 동기화 오류`;
        errors.push(message);
        const fallbackCached = existingMap.get(fullName);
        if (fallbackCached) {
          results.push(fallbackCached);
        }
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, selectedRepos.length)) }, () =>
      worker(),
    ),
  );

  // 선택 순서를 유지하지 않고 최근 푸시순으로 기본 정렬해 저장
  results.sort((a, b) => new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime());

  return { repos: results, errors, rateLimit: latestRateLimit };
}
