# DEPLOY.md — Repo Cockpit 배포 및 Cloudflare D1 / Webhook 가이드

## 1. 정적 앱 기본 배포 (Cloudflare Pages)

- **Production branch:** `main`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Node 버전:** `.nvmrc` (`22`) 자동 인식

`functions/api/*` 디렉터리는 Cloudflare Pages Functions로 자동 배포되며, 같은 도메인(`https://repo-cockpit.goguma.app`)에서 CORS 없이 동작합니다.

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

### 2.2 Cloudflare Pages 바인딩 및 시크릿 설정

Cloudflare 대시보드 → **Workers & Pages** → `repo-cockpit` → **Settings**:

1. **Bindings → Add → D1 database**
   - Variable name: `DB`
   - D1 database: `repo-cockpit-db`
2. **Variables and Secrets → Add (Encrypted Secret)**
   - `SYNC_SECRET`: 멀티 디바이스 동기화용 개인 패스프레이즈 (충분히 긴 무작위 문자열 권장)
   - `GITHUB_WEBHOOK_SECRET`: GitHub Webhook HMAC-SHA256 검증용 시크릿 (Webhook 사용 시)

설정 저장 후 최신 커밋을 재배포하면 `/api/sync`, `/api/portfolio`, `/api/webhook/github`가 즉시 활성화됩니다.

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
- **비공개(Private) 저장소는 `public: true`가 있더라도 서버(`functions/api/sync.ts` 및 `functions/api/portfolio.ts`)에서 이중으로 차단**됩니다.
- 내부 작업 메모(`nextAction`), 마크다운 원문, GitHub 토큰은 공개 API 응답에서 완전히 제외됩니다.
- 공유 URL: `https://repo-cockpit.goguma.app/portfolio`
