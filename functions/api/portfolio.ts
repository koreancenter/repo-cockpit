import { jsonResponse, type PagesContext } from './_shared';

interface RawCachedRepo {
  fullName: string;
  name: string;
  title: string;
  description: string;
  stage: string;
  priority: string;
  targetWindow: string;
  stack?: string[];
  infra?: string[];
  tools?: string[];
  deployUrl?: string;
  htmlUrl: string;
  pushedAt: string;
}

/**
 * GET /api/portfolio
 * Public read-only endpoint returning repositories explicitly marked `public: true`.
 * For private repositories, GitHub repository URLs and owner slugs are stripped
 * while keeping app metadata and deploy URLs visible.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  if (!context.env.DB) {
    return jsonResponse(
      { items: [], configured: false },
      200,
      { 'Cache-Control': 'public, max-age=60' },
    );
  }

  const rows = await context.env.DB.prepare(
    `SELECT payload_json, is_private FROM repos_cache
     WHERE is_public = 1
     ORDER BY pushed_at DESC`,
  ).all<{ payload_json: string; is_private: number }>();

  const items = [];
  for (const row of rows.results) {
    try {
      const r = JSON.parse(row.payload_json) as RawCachedRepo;
      const isPrivate = row.is_private === 1;
      items.push({
        fullName: isPrivate ? r.name : r.fullName,
        name: r.name,
        title: r.title,
        description: r.description ?? '',
        stage: r.stage,
        priority: r.priority,
        targetWindow: r.targetWindow ?? 'Backlog',
        stack: Array.isArray(r.stack) ? r.stack : [],
        infra: Array.isArray(r.infra) ? r.infra : [],
        tools: Array.isArray(r.tools) ? r.tools : [],
        deployUrl: r.deployUrl ?? '',
        htmlUrl: isPrivate ? '' : r.htmlUrl,
        pushedAt: r.pushedAt,
      });
    } catch {
      // Ignore malformed rows
    }
  }

  return jsonResponse(
    { items, configured: true },
    200,
    { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
  );
}
