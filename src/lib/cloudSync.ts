import type { PublicPortfolioItem, RepoMeta } from '../types/cockpit';

export interface CloudSyncSnapshot {
  repos: RepoMeta[];
  selectedRepos: string[];
  customStackMap: Record<string, string>;
  updatedAt: string | null;
}

export interface PortfolioResponse {
  items: PublicPortfolioItem[];
  configured: boolean;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // Ignore non-JSON error responses (e.g., local Vite dev server without Pages Functions)
  }
  if (response.status === 404) {
    return '클라우드 동기화 API(/api/sync)를 찾을 수 없습니다. Cloudflare Pages 배포 환경에서 사용해 주세요.';
  }
  return `${fallback} (HTTP ${response.status})`;
}

/**
 * Cloudflare D1에 저장된 메타데이터 캐시 및 Allowlist를 불러옵니다.
 */
export async function pullFromCloud(syncSecret: string): Promise<CloudSyncSnapshot> {
  const response = await fetch('/api/sync', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${syncSecret.trim()}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '클라우드 불러오기 실패'));
  }
  return (await response.json()) as CloudSyncSnapshot;
}

/**
 * 현재 로컬 캐시(RepoMeta[])와 Allowlist를 Cloudflare D1에 업로드합니다.
 * GitHub PAT는 절대 전송하지 않습니다.
 */
export async function pushToCloud(
  syncSecret: string,
  payload: {
    repos: RepoMeta[];
    selectedRepos: string[];
    customStackMap?: Record<string, string>;
  },
): Promise<{ ok: boolean; count: number; updatedAt: string }> {
  const response = await fetch('/api/sync', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${syncSecret.trim()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      repos: payload.repos,
      selectedRepos: payload.selectedRepos,
      customStackMap: payload.customStackMap ?? {},
    }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '클라우드 업로드 실패'));
  }
  return (await response.json()) as { ok: boolean; count: number; updatedAt: string };
}

/**
 * 공개 포트폴리오 API(/api/portfolio)에서 `public: true` 공개 프로젝트 목록을 조회합니다.
 */
export async function fetchPublicPortfolio(): Promise<PortfolioResponse> {
  const response = await fetch('/api/portfolio', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '포트폴리오 조회 실패'));
  }
  return (await response.json()) as PortfolioResponse;
}
