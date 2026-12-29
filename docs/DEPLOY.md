# DEPLOY.md — Repo Cockpit 배포 및 Cloudflare D1 / Webhook 가이드

## 1. 기본 배포 (Cloudflare Workers with Static Assets)

- **Production branch:** `main`
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy` (Cloudflare Workers Git 연동 기본값)
- **Node 버전:** `.nvmrc` (`22`) 자동 인식

`wrangler.toml`의 `main = "worker/index.ts"`와 `[assets]` 설정으로 정적 파일(`dist/`)과 API(`/api/*`)가 같은 도메인(`https://repo-cockpit.goguma.app`)에서 CORS 없이 함께 배포됩니다.

---

## 2. Track C — Cloudflare D1 멀티 디바이스 동기화 설정

### 2.1 D1 데이터베이스 생성 및 스키마 적용

```bash
# 1. D1 데이터베이스 생성
npx wrangler d1 create repo-cockpit-db

# 2. 출력된 database_id를 wrangler.toml의 database_id에 입력

# 3. 원격 D1에 초기 스키마 마이그레이션 적용
npx wrangler d1 migrations apply repo-cockpit-db --remote
```

### 2.2 배포 후 시크릿 설정 (중요 순서)

> **주의:** 정적 자산만 배포된 Worker에는 대시보드에서 Bindings를 추가할 수 없습니다(`Bindings cannot be added to a Worker that only has static assets`).
> 먼저 `worker/index.ts`와 `wrangler.toml`이 포함된 커밋을 **`git push origin main`**으로 배포하면:
> 1. `wrangler.toml`의 `[[d1_databases]]` 설정이 **자동으로 `DB` 바인딩에 연결**됩니다.
> 2. Worker 코드가 활성화되므로 대시보드 **Settings → Variables and Secrets**에서 아래 시크릿을 등록할 수 있습니다.

- `SYNC_SECRET`: 멀티 디바이스 동기화용 개인 패스프레이즈 (충분히 긴 무작위 문자열 권장)
- `GITHUB_WEBHOOK_SECRET`: GitHub Webhook HMAC-SHA256 검증용 시크릿 (Webhook 사용 시)

---

## 3. GitHub Webhook 자동 갱신 설정 (선택)

추적 중인 저장소(또는 조직)의 **Settings → Webhooks → Add webhook**:

| 항목 | 값 |
| :--- | :--- |
| Payload URL | `https://repo-cockpit.goguma.app/api/webhook/github` |
| Content type | `application/json` |
| Secret | Cloudflare에 등록한 `GITHUB_WEBHOOK_SECRET`과 동일한 값 |
| Which events | **Just the push event** |

푸시가 발생하면 D1 캐시의 `pushedAt`과 최신 커밋 메시지가 자동으로 갱신됩니다.

---

## 4. 읽기 전용 공개 포트폴리오 (`/portfolio`)

- 공개할 저장소의 `SPEC.md` Frontmatter 또는 `project.meta.json`에 `public: true`를 추가합니다.
- **비공개(Private) 저장소**라도 `public: true`를 명시하면 포트폴리오 카드(앱 이름·설명·단계·스택·배포 사이트)가 표시되며, GitHub 저장소 링크(`htmlUrl`)와 소유자 슬러그는 자동으로 숨겨집니다.
- 내부 작업 메모(`nextAction`), 마크다운 원문, GitHub 토큰은 공개 API 응답에서 완전히 제외됩니다.
- 공유 URL: `https://repo-cockpit.goguma.app/portfolio`
