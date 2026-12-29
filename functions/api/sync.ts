import { jsonResponse, verifySyncAuth, type PagesContext } from './_shared';

interface StoredRepoPayload {
  fullName: string;
  isPrivate?: boolean;
  isPublic?: boolean;
  pushedAt?: string;
  [key: string]: unknown;
}

interface SyncPutBody {
  repos: StoredRepoPayload[];
  selectedRepos: string[];
  customStackMap?: Record<string, string>;
}

/**
 * GET /api/sync
 * Returns synced Allowlist, custom stack map, and cached RepoMeta[] from Cloudflare D1.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const authErr = verifySyncAuth(context.request, context.env);
  if (authErr) return authErr;

  const db = context.env.DB!;

  const stateRow = await db
    .prepare(
      'SELECT selected_repos_json, custom_stack_map_json, updated_at FROM cockpit_state WHERE id = 1',
    )
    .first<{
      selected_repos_json: string;
      custom_stack_map_json: string;
      updated_at: string;
    }>();

  const repoRows = await db
    .prepare('SELECT payload_json FROM repos_cache ORDER BY pushed_at DESC')
    .all<{ payload_json: string }>();

  const repos: unknown[] = [];
  for (const row of repoRows.results) {
    try {
      repos.push(JSON.parse(row.payload_json));
    } catch {
      // Skip malformed rows safely
    }
  }

  let selectedRepos: string[] = [];
  let customStackMap: Record<string, string> = {};
  if (stateRow) {
    try {
      selectedRepos = JSON.parse(stateRow.selected_repos_json) as string[];
    } catch {
      selectedRepos = [];
    }
    try {
      customStackMap = JSON.parse(stateRow.custom_stack_map_json) as Record<string, string>;
    } catch {
      customStackMap = {};
    }
  }

  return jsonResponse({
    repos,
    selectedRepos,
    customStackMap,
    updatedAt: stateRow?.updated_at ?? null,
  });
}

/**
 * PUT /api/sync
 * Replaces synced workspace metadata & repo cache in Cloudflare D1.
 * Note: GitHub PATs are NEVER accepted or stored by this endpoint.
 */
export async function onRequestPut(context: PagesContext): Promise<Response> {
  const authErr = verifySyncAuth(context.request, context.env);
  if (authErr) return authErr;

  let body: SyncPutBody;
  try {
    body = (await context.request.json()) as SyncPutBody;
  } catch {
    return jsonResponse({ error: '요청 JSON 본문이 올바르지 않습니다.' }, 400);
  }

  if (!Array.isArray(body.repos) || !Array.isArray(body.selectedRepos)) {
    return jsonResponse({ error: 'repos 및 selectedRepos 배열이 필요합니다.' }, 400);
  }

  const db = context.env.DB!;
  const nowIso = new Date().toISOString();

  const statements = [
    db
      .prepare(
        `INSERT INTO cockpit_state (id, selected_repos_json, custom_stack_map_json, updated_at)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           selected_repos_json = excluded.selected_repos_json,
           custom_stack_map_json = excluded.custom_stack_map_json,
           updated_at = excluded.updated_at`,
      )
      .bind(
        JSON.stringify(body.selectedRepos),
        JSON.stringify(body.customStackMap ?? {}),
        nowIso,
      ),
    db.prepare('DELETE FROM repos_cache'),
  ];

  for (const repo of body.repos) {
    if (!repo || typeof repo.fullName !== 'string' || !repo.fullName.includes('/')) {
      continue;
    }
    const isPrivate = repo.isPrivate ? 1 : 0;
    // 비공개 저장소는 실수로 public: true가 있더라도 포트폴리오에 절대 노출되지 않도록 강제 차단
    const isPublic = repo.isPublic && !repo.isPrivate ? 1 : 0;
    const pushedAt = typeof repo.pushedAt === 'string' ? repo.pushedAt : nowIso;

    statements.push(
      db
        .prepare(
          `INSERT INTO repos_cache (full_name, is_public, is_private, payload_json, pushed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(repo.fullName, isPublic, isPrivate, JSON.stringify(repo), pushedAt, nowIso),
    );
  }

  await db.batch(statements);

  return jsonResponse({
    ok: true,
    count: body.repos.length,
    updatedAt: nowIso,
  });
}
