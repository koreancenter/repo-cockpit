import type { PriorityType, StageType } from '../types/cockpit';

const VALID_STAGES = new Set<StageType>([
  'idea',
  'spec',
  'mvp',
  'beta',
  'live',
  'paused',
  'untracked',
]);

const VALID_PRIORITIES = new Set<PriorityType>(['P0', 'P1', 'P2']);

export interface ParsedSpecMeta {
  title?: string;
  stage: StageType;
  priority: PriorityType;
  targetWindow: string;
  tools: string[];
  infra: string[];
  deployUrl: string;
  nextAction: string;
  isPublic?: boolean;
}

/**
 * GitHub Contents API Base64 응답을 UTF-8 한글 깨짐 없이 디코딩합니다.
 */
export function decodeBase64Utf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  const items: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
    } else if (ch === ',' && !inSingle && !inDouble) {
      const cleaned = unquote(current);
      if (cleaned) items.push(cleaned);
      current = '';
    } else {
      current += ch;
    }
  }
  const last = unquote(current);
  if (last) items.push(last);
  return items;
}

/**
 * SPEC.md 상단 YAML Frontmatter를 안전하게 파싱합니다.
 * 누락되거나 파싱에 실패해도 앱이 멈추지 않고 Fallback(untracked / P2 / Backlog)을 반환합니다.
 */
export function parseSpecFrontmatter(markdown?: string): {
  meta: ParsedSpecMeta;
  body: string;
} {
  const fallback: ParsedSpecMeta = {
    stage: 'untracked',
    priority: 'P2',
    targetWindow: 'Backlog',
    tools: [],
    infra: [],
    deployUrl: '',
    nextAction: '',
  };

  if (!markdown) {
    return { meta: fallback, body: '' };
  }

  const normalized = markdown.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) {
    return { meta: fallback, body: normalized };
  }

  const yamlBlock = match[1];
  const body = normalized.slice(match[0].length);
  const record: Record<string, string | string[]> = {};

  const lines = yamlBlock.split('\n');
  let activeListKey: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (activeListKey && trimmed.startsWith('- ')) {
      const itemVal = unquote(stripInlineComment(trimmed.slice(2)));
      if (itemVal) {
        const existing = record[activeListKey];
        if (Array.isArray(existing)) {
          existing.push(itemVal);
        } else {
          record[activeListKey] = [itemVal];
        }
      }
      continue;
    }

    activeListKey = null;
    const colonIdx = rawLine.indexOf(':');
    if (colonIdx === -1) continue;

    const key = rawLine.slice(0, colonIdx).trim();
    const rawVal = stripInlineComment(rawLine.slice(colonIdx + 1));

    if (!key) continue;

    if (rawVal === '') {
      record[key] = [];
      activeListKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      record[key] = parseInlineArray(rawVal);
    } else {
      record[key] = unquote(rawVal);
    }
  }

  const rawStage = typeof record.stage === 'string' ? record.stage.toLowerCase() : '';
  const stage: StageType = VALID_STAGES.has(rawStage as StageType)
    ? (rawStage as StageType)
    : 'untracked';

  const rawPriority = typeof record.priority === 'string' ? record.priority.toUpperCase() : '';
  const priority: PriorityType = VALID_PRIORITIES.has(rawPriority as PriorityType)
    ? (rawPriority as PriorityType)
    : 'P2';

  const targetWindow =
    typeof record.target_window === 'string' && record.target_window.trim()
      ? record.target_window.trim()
      : 'Backlog';

  const toStringArray = (val: string | string[] | undefined): string[] => {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (typeof val === 'string' && val.trim()) return [val.trim()];
    return [];
  };

  const rawPublic = typeof record.public === 'string' ? record.public.toLowerCase() : '';
  const isPublic = rawPublic === 'true';

  return {
    meta: {
      title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined,
      stage,
      priority,
      targetWindow,
      tools: toStringArray(record.tools),
      infra: toStringArray(record.infra),
      deployUrl: typeof record.deploy_url === 'string' ? record.deploy_url.trim() : '',
      nextAction: typeof record.next_action === 'string' ? record.next_action.trim() : '',
      isPublic,
    },
    body,
  };
}

/**
 * project.meta.json 파일을 안전하게 파싱합니다.
 * snake_case(target_window)와 camelCase(targetWindow) 키를 모두 허용합니다.
 */
export function parseProjectMetaJson(jsonText?: string): Partial<ParsedSpecMeta> | null {
  if (!jsonText) return null;
  try {
    const raw = JSON.parse(jsonText) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

    const result: Partial<ParsedSpecMeta> = {};

    if (typeof raw.title === 'string' && raw.title.trim()) {
      result.title = raw.title.trim();
    }
    if (typeof raw.stage === 'string') {
      const normalizedStage = raw.stage.trim().toLowerCase() as StageType;
      if (VALID_STAGES.has(normalizedStage)) {
        result.stage = normalizedStage;
      }
    }
    if (typeof raw.priority === 'string') {
      const normalizedPriority = raw.priority.trim().toUpperCase() as PriorityType;
      if (VALID_PRIORITIES.has(normalizedPriority)) {
        result.priority = normalizedPriority;
      }
    }
    const rawWindow = raw.target_window ?? raw.targetWindow;
    if (typeof rawWindow === 'string' && rawWindow.trim()) {
      result.targetWindow = rawWindow.trim();
    }
    if (Array.isArray(raw.tools)) {
      result.tools = raw.tools
        .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
        .map((v) => v.trim());
    }
    if (Array.isArray(raw.infra)) {
      result.infra = raw.infra
        .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
        .map((v) => v.trim());
    }
    const rawDeploy = raw.deploy_url ?? raw.deployUrl;
    if (typeof rawDeploy === 'string') {
      result.deployUrl = rawDeploy.trim();
    }
    const rawNext = raw.next_action ?? raw.nextAction;
    if (typeof rawNext === 'string') {
      result.nextAction = rawNext.trim();
    }
    const rawPublic = raw.public ?? raw.isPublic;
    if (typeof rawPublic === 'boolean') {
      result.isPublic = rawPublic;
    }

    return result;
  } catch {
    return null;
  }
}

/**
 * project.meta.json > SPEC.md Frontmatter > Fallback 순으로 메타데이터를 병합합니다.
 */
export function resolveRepoMetadata(
  projectMetaJsonText?: string,
  specMarkdown?: string,
): { meta: ParsedSpecMeta; metaSource: 'project.meta.json' | 'SPEC.md' | 'fallback' } {
  const { meta: specMeta } = parseSpecFrontmatter(specMarkdown);
  const jsonMeta = parseProjectMetaJson(projectMetaJsonText);

  const hasSpecFrontmatter = Boolean(
    specMarkdown && /^---\n[\s\S]*?\n---(?:\n|$)/.test(specMarkdown.replace(/\r\n/g, '\n')),
  );

  if (jsonMeta && Object.keys(jsonMeta).length > 0) {
    return {
      meta: {
        title: jsonMeta.title ?? specMeta.title,
        stage: jsonMeta.stage ?? specMeta.stage,
        priority: jsonMeta.priority ?? specMeta.priority,
        targetWindow: jsonMeta.targetWindow ?? specMeta.targetWindow,
        tools: jsonMeta.tools && jsonMeta.tools.length > 0 ? jsonMeta.tools : specMeta.tools,
        infra: jsonMeta.infra && jsonMeta.infra.length > 0 ? jsonMeta.infra : specMeta.infra,
        deployUrl: jsonMeta.deployUrl || specMeta.deployUrl,
        nextAction: jsonMeta.nextAction || specMeta.nextAction,
        isPublic: jsonMeta.isPublic ?? specMeta.isPublic ?? false,
      },
      metaSource: 'project.meta.json',
    };
  }

  return {
    meta: specMeta,
    metaSource: hasSpecFrontmatter ? 'SPEC.md' : 'fallback',
  };
}

const STACK_RULES: Array<{ match: (pkg: string) => boolean; tag: string }> = [
  { match: (p) => p === 'next', tag: 'Next.js' },
  { match: (p) => p === 'react' || p === 'react-dom', tag: 'React' },
  { match: (p) => p === 'vue', tag: 'Vue' },
  { match: (p) => p === 'nuxt', tag: 'Nuxt' },
  { match: (p) => p === 'svelte', tag: 'Svelte' },
  { match: (p) => p === 'astro', tag: 'Astro' },
  { match: (p) => p === 'typescript', tag: 'TypeScript' },
  { match: (p) => p === 'vite', tag: 'Vite' },
  { match: (p) => p === 'tailwindcss' || p === '@tailwindcss/vite', tag: 'Tailwind' },
  { match: (p) => p.startsWith('@tiptap/'), tag: 'Tiptap' },
  { match: (p) => p === 'wrangler' || p.startsWith('@cloudflare/'), tag: 'Cloudflare' },
  { match: (p) => p === 'hono', tag: 'Hono' },
  { match: (p) => p === 'express', tag: 'Express' },
  { match: (p) => p === 'fastify', tag: 'Fastify' },
  { match: (p) => p === 'prisma' || p === '@prisma/client', tag: 'Prisma' },
  { match: (p) => p === 'drizzle-orm', tag: 'Drizzle' },
  { match: (p) => p.startsWith('@supabase/'), tag: 'Supabase' },
  { match: (p) => p === 'firebase' || p.startsWith('firebase-'), tag: 'Firebase' },
  { match: (p) => p === 'electron', tag: 'Electron' },
  { match: (p) => p.startsWith('@tauri-apps/'), tag: 'Tauri' },
  { match: (p) => p === 'zustand', tag: 'Zustand' },
  { match: (p) => p.startsWith('@tanstack/'), tag: 'TanStack' },
  { match: (p) => p === 'three', tag: 'Three.js' },
  { match: (p) => p === 'vitest', tag: 'Vitest' },
  { match: (p) => p === 'playwright' || p === '@playwright/test', tag: 'Playwright' },
];

/**
 * package.json의 dependencies / devDependencies에서 표준 기술 스택 태그를 자동 추출합니다.
 * 사용자 커스텀 매핑(customStackMap)이 있으면 함께 적용합니다.
 */
export function extractStackFromPackageJson(
  jsonText?: string,
  customStackMap?: Record<string, string>,
): string[] {
  if (!jsonText) return [];
  try {
    const parsed = JSON.parse(jsonText) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const pkgNames = [
      ...Object.keys(parsed.dependencies ?? {}),
      ...Object.keys(parsed.devDependencies ?? {}),
    ];
    const tags = new Set<string>();
    for (const rule of STACK_RULES) {
      if (pkgNames.some((pkg) => rule.match(pkg))) {
        tags.add(rule.tag);
      }
    }
    if (customStackMap) {
      for (const pkg of pkgNames) {
        const customTag = customStackMap[pkg];
        if (customTag && customTag.trim()) {
          tags.add(customTag.trim());
        }
      }
    }
    return Array.from(tags);
  } catch {
    return [];
  }
}

/**
 * ISO 타임스탬프를 한국어 상대 시각으로 포맷하고 30일 이상 미갱신 여부를 반환합니다.
 */
export function formatRelativeTime(isoDate?: string | null): {
  label: string;
  isStale: boolean;
} {
  if (!isoDate) return { label: '-', isStale: true };
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return { label: '-', isStale: true };

  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return { label: '방금 전', isStale: false };
  if (diffMin < 60) return { label: `${diffMin}분 전`, isStale: false };
  if (diffHour < 24) return { label: `${diffHour}시간 전`, isStale: false };
  if (diffDay < 30) return { label: `${diffDay}일 전`, isStale: false };
  if (diffDay < 365) return { label: `${Math.floor(diffDay / 30)}개월 전`, isStale: true };
  return { label: `${Math.floor(diffDay / 365)}년 전`, isStale: true };
}

export function formatSyncClock(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

const TREE_STACK_RULES: Array<{ match: (lowerPath: string) => boolean; tag: string }> = [
  {
    match: (p) => p === 'pyproject.toml' || p === 'requirements.txt' || p === 'setup.py',
    tag: 'Python',
  },
  { match: (p) => p === 'cargo.toml', tag: 'Rust' },
  { match: (p) => p === 'go.mod', tag: 'Go' },
  {
    match: (p) =>
      p === 'dockerfile' ||
      p === 'docker-compose.yml' ||
      p === 'docker-compose.yaml' ||
      p === 'compose.yml',
    tag: 'Docker',
  },
  {
    match: (p) => p === 'wrangler.toml' || p === 'wrangler.json' || p === 'wrangler.jsonc',
    tag: 'Cloudflare',
  },
  { match: (p) => p === 'vercel.json', tag: 'Vercel' },
  { match: (p) => p === 'firebase.json', tag: 'Firebase' },
  { match: (p) => p === 'supabase/config.toml', tag: 'Supabase' },
  { match: (p) => p === 'pubspec.yaml', tag: 'Flutter' },
  { match: (p) => p === 'package.swift', tag: 'Swift' },
  { match: (p) => p === 'gemfile', tag: 'Ruby' },
  {
    match: (p) => p === 'pom.xml' || p === 'build.gradle' || p === 'build.gradle.kts',
    tag: 'Java',
  },
  { match: (p) => p === 'composer.json', tag: 'PHP' },
];

/**
 * Git Trees API 파일 경로 목록에서 비-Node 생태계 및 인프라 스택 태그를 자동 감지합니다.
 */
export function extractStackFromTree(filePaths: string[]): string[] {
  const lowerPaths = filePaths.map((p) => p.toLowerCase());
  const tags = new Set<string>();
  for (const rule of TREE_STACK_RULES) {
    if (lowerPaths.some((p) => rule.match(p))) {
      tags.add(rule.tag);
    }
  }
  return Array.from(tags);
}

export interface MarkdownHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/**
 * 마크다운 본문에서 펜스 코드 블록 외부의 H1~H3 헤딩을 추출합니다.
 */
export function extractMarkdownHeadings(markdown: string): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  const counts = new Map<string, number>();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;

  for (const line of lines) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = line.match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (!match) continue;
    const level = match[1].length as 1 | 2 | 3;
    const text = match[2].replace(/[`*_~]/g, '').trim();
    if (!text) continue;

    const baseSlug = slugifyHeading(text) || `section-${headings.length + 1}`;
    const seen = counts.get(baseSlug) ?? 0;
    counts.set(baseSlug, seen + 1);
    const id = seen === 0 ? baseSlug : `${baseSlug}-${seen}`;

    headings.push({ id, level, text });
  }
  return headings;
}

/**
 * Frontmatter가 없는 저장소에 바로 붙여넣을 수 있는 SPEC.md YAML Frontmatter 템플릿을 생성합니다.
 */
export function buildSpecFrontmatterTemplate(repoName: string): string {
  const now = new Date();
  const yyyyMm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return [
    '---',
    `title: "${repoName}"`,
    'stage: "mvp"',
    'priority: "P1"',
    `target_window: "${yyyyMm}"`,
    'tools: ["VS Code"]',
    'infra: ["Cloudflare Pages"]',
    'deploy_url: ""',
    'next_action: "핵심 기능 명세 및 다음 작업 작성"',
    'public: false',
    '---',
  ].join('\n');
}
