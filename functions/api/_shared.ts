export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
}

export interface CockpitEnv {
  DB?: D1Database;
  SYNC_SECRET?: string;
  GITHUB_WEBHOOK_SECRET?: string;
}

export interface PagesContext {
  request: Request;
  env: CockpitEnv;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

/**
 * Constant-time string comparison to prevent timing side-channel leaks on secrets.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i += 1) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

/**
 * Validates `Authorization: Bearer <SYNC_SECRET>` header against `env.SYNC_SECRET`.
 */
export function verifySyncAuth(request: Request, env: CockpitEnv): Response | null {
  if (!env.DB) {
    return jsonResponse(
      { error: 'Cloudflare D1 바인딩(DB)이 설정되지 않았습니다.' },
      503,
    );
  }
  if (!env.SYNC_SECRET) {
    return jsonResponse(
      { error: 'Cloudflare Pages 환경 변수 SYNC_SECRET이 설정되지 않았습니다.' },
      503,
    );
  }
  const auth = request.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Sync Key 인증 헤더가 필요합니다.' }, 401);
  }
  const token = auth.slice('Bearer '.length).trim();
  if (!token || !constantTimeEqual(token, env.SYNC_SECRET.trim())) {
    return jsonResponse({ error: '유효하지 않은 Sync Key입니다.' }, 403);
  }
  return null;
}

/**
 * Verifies GitHub Webhook `X-Hub-Signature-256` using Web Crypto HMAC-SHA256.
 */
export async function verifyGitHubSignature(
  secret: string,
  payload: string,
  signatureHeader: string | null,
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = signatureHeader.slice('sha256='.length).toLowerCase();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const computedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return constantTimeEqual(computedHex, expectedHex);
}
