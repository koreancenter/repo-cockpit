import { jsonResponse, verifyGitHubSignature, type PagesContext } from '../_shared';

interface GitHubPushPayload {
  repository?: {
    full_name?: string;
    pushed_at?: number | string;
    private?: boolean;
  };
  head_commit?: {
    message?: string;
    timestamp?: string;
  };
}

/**
 * POST /api/webhook/github
 * Receives GitHub `push` webhooks verified with HMAC-SHA256 (`X-Hub-Signature-256`)
 * and immediately updates `pushedAt` and `lastCommitMessage` in Cloudflare D1.
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  if (!context.env.DB || !context.env.GITHUB_WEBHOOK_SECRET) {
    return jsonResponse(
      { error: 'Webhook 수신을 위한 DB 또는 GITHUB_WEBHOOK_SECRET 설정이 필요합니다.' },
      503,
    );
  }

  const rawBody = await context.request.text();
  const signature = context.request.headers.get('X-Hub-Signature-256');
  const valid = await verifyGitHubSignature(
    context.env.GITHUB_WEBHOOK_SECRET.trim(),
    rawBody,
    signature,
  );

  if (!valid) {
    return jsonResponse({ error: 'Webhook 서명 검증에 실패했습니다.' }, 401);
  }

  const eventType = context.request.headers.get('X-GitHub-Event') ?? '';
  if (eventType === 'ping') {
    return jsonResponse({ ok: true, event: 'ping' });
  }
  if (eventType !== 'push') {
    return jsonResponse({ ok: true, ignored: eventType });
  }

  let payload: GitHubPushPayload;
  try {
    payload = JSON.parse(rawBody) as GitHubPushPayload;
  } catch {
    return jsonResponse({ error: '유효하지 않은 Webhook JSON입니다.' }, 400);
  }

  const fullName = payload.repository?.full_name;
  if (!fullName) {
    return jsonResponse({ error: 'repository.full_name이 누락되었습니다.' }, 400);
  }

  const existing = await context.env.DB.prepare(
    'SELECT payload_json, is_public, is_private FROM repos_cache WHERE full_name = ?',
  )
    .bind(fullName)
    .first<{ payload_json: string; is_public: number; is_private: number }>();

  if (!existing) {
    return jsonResponse({ ok: true, skipped: 'not_tracked', fullName });
  }

  const nowIso = new Date().toISOString();
  const pushedAt = payload.head_commit?.timestamp || nowIso;
  const commitMsg = payload.head_commit?.message?.split('\n')[0]?.trim();

  const cached = JSON.parse(existing.payload_json) as Record<string, unknown>;
  cached.pushedAt = pushedAt;
  if (commitMsg) {
    cached.lastCommitMessage = commitMsg;
  }
  // ETag를 비워 다음 클라이언트 동기화 시 문서 변경분까지 자동 반영되도록 유도
  delete cached.etag;
  cached.syncedAt = nowIso;

  const isPrivate =
    typeof payload.repository?.private === 'boolean'
      ? payload.repository.private
        ? 1
        : 0
      : existing.is_private;
  const isPublic = isPrivate === 1 ? 0 : existing.is_public;

  await context.env.DB.prepare(
    `UPDATE repos_cache
     SET payload_json = ?, pushed_at = ?, updated_at = ?, is_private = ?, is_public = ?
     WHERE full_name = ?`,
  )
    .bind(JSON.stringify(cached), pushedAt, nowIso, isPrivate, isPublic, fullName)
    .run();

  return jsonResponse({ ok: true, updated: fullName, pushedAt });
}
