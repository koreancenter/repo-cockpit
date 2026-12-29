# ROADMAP.md — Repo Cockpit 개발 공정표

본 로드맵은 관리 도구 제작 자체가 본업인 앱 개발을 지연시키지 않도록 **v1.0 MVP를 1~2일(4개 마일스톤) 안에 완료**하는 것을 최우선 목표로 합니다.

> **체크 기준:** 실제 동작을 검증한 항목만 `[x]`로 표시합니다. (v1.0 MVP 전체 항목이 `https://repo-cockpit.goguma.app` 배포 환경에서 검증 완료되었습니다.)

---

## M0. 프로젝트 초기화 및 디자인 토큰 구축
**목표:** Vite 기반 프로젝트 골격을 세우고 `DESIGN.md`의 Cool Obsidian 스타일 기반을 확정합니다.

- [x] Vite + React + TypeScript + Tailwind CSS 프로젝트 생성
- [x] `src/index.css`에 Cool Obsidian 표면 토큰, 주얼 컬러 토큰, `tabular-nums`, 슬림 스크롤바, `@media print` 규칙 반영
- [x] 기본 타입 정의 (`RepoMeta`, `StageType`, `PriorityType`, `CachedDoc`, `SyncStatus`)
- [x] 상단 헤더 바(`h-12`) 및 빈 상태(Empty State) 레이아웃 뼈대 구현

**완료 기준:** 로컬 개발 서버에서 Cool Obsidian 배경, 서체(`Pretendard` / `JetBrains Mono`), 상단 헤더가 오류 없이 렌더링된다.

---

## M1. GitHub API 연동 및 로컬 캐시 엔진
**목표:** PAT 인증, 저장소 선택(Allowlist), 자동 파싱, IndexedDB 캐싱을 완성합니다.

- [x] 설정 모달 구현 (상단 고정 유리 모달): PAT 입력·검증, 저장소 체크박스 선택, 전체 캐시/토큰 초기화
- [x] GitHub REST API 클라이언트 구현
  - [x] 저장소 목록 조회 및 최신 커밋 1건 조회
  - [x] `Git Trees API`로 루트 및 `/docs` 내 대상 파일(`package.json`, `SPEC/DESIGN/ROADMAP/DEPLOY/README.md`) 경로 일괄 탐색
  - [x] `ETag` / `If-None-Match` 조건부 요청 및 Rate Limit 잔여량 추적
- [x] 파서 모듈 구현
  - [x] `package.json` 의존성 기반 기술 스택 태그 자동 매핑
  - [x] `SPEC.md` YAML Frontmatter 파싱 및 Fallback(`untracked` / `P2`) 예외 처리
  - [x] GitHub Contents API Base64 응답의 UTF-8 한글 디코딩 처리
- [x] IndexedDB 캐시 레이어 구현 (앱 로드 시 즉시 렌더링 + 수동 동기화 갱신)

**완료 기준:** 실제 GitHub 저장소 3개 이상을 연동해 동기화한 뒤, 새로고침·오프라인 상태에서도 1초 이내에 데이터가 복원된다.

---

## M2. 3가지 마스터 뷰 구현
**목표:** 캐시된 프로젝트 데이터를 목적에 따라 3가지 시점으로 전환해 조감할 수 있게 합니다.

- [x] **마스터 테이블 뷰 (기본):**
  - [x] 컬럼 렌더링 (`앱 이름`, `단계`, `우선순위`, `목표 시점`, `스택 & 인프라`, `개발 툴`, `최근 커밋`, `Next Action`, `링크`)
  - [x] 단계·우선순위·스택 필터링, 정렬(우선순위 / 최근 커밋일), 실시간 텍스트 검색
  - [x] 스택/툴 3개 초과 시 `+N` 축약 및 30일 이상 미갱신 항목 톤 다운
- [x] **단계별 보드 뷰:**
  - [x] `Idea` ~ `Paused` 컬럼 배치 및 좌측 2px 주얼 인레이 카드 적용
  - [x] `P0` 또는 `mvp` 단계 앱이 3개 이상일 때 상단 WIP 경고 배너 표시
- [x] **타임라인 뷰:**
  - [x] `target_window` 기준 그룹화 (`2027-01`, `2027-02`, `Backlog` 등) 및 동시 진행 겹침 확인

**완료 기준:** Frontmatter가 있는 저장소와 없는 저장소가 섞여 있어도 3개 뷰 전환, 필터, 정렬이 깨짐 없이 동작한다.

---

## M3. 통합 문서 리더 및 정적 배포 (v1.0 MVP 완료)
**목표:** 개별 앱의 설계 문서를 쾌적하게 열람하고, Cloudflare Pages에 배포해 실사용을 시작합니다.

- [x] 우측 슬라이드 문서 리더(`min(820px, 65vw)`) 구현 및 `Esc` 키 닫기 지원
- [x] 존재하는 문서(`SPEC`, `DESIGN`, `ROADMAP`, `DEPLOY`, `README`)만 탭으로 동적 활성화
- [x] 마크다운 GFM 렌더링 (표, 코드 블록, 체크리스트, Raw HTML 차단 Sanitize)
- [x] 상단 행동 단절 해소 바 구현 (`[GitHub에서 수정]`, `[저장소]`, `[배포 사이트]`)
- [x] 문서 리더 인쇄(`@media print`) 테스트 (라이트 페이퍼 변환 확인)
- [x] Cloudflare Pages 배포 및 실제 보유 저장소 2~3개 연결 실사용 시작

**완료 기준:** 배포된 URL에서 본인 저장소 문서를 열람하고, `[GitHub에서 수정]` 클릭 시 해당 파일 편집 페이지로 정확히 이동한다.

---

## Post-MVP 고도화 로드맵 (v1.1 ~ v2.0)

### Track A. 실사용 마찰 제거 (v1.1 · Zero-Backend 유지) — 완료
- [x] **자체 메타데이터 최신화:** `docs/SPEC.md`의 `stage: "live"`, `deploy_url: "https://repo-cockpit.goguma.app"` 반영
- [x] **메타데이터 규격 확장:** `project.meta.json` 보조 지원 (`project.meta.json` > `SPEC.md` Frontmatter > Fallback 우선순위)
- [x] **설정 백업/복원:** Allowlist, 로컬 IDE 경로, 커스텀 스택 매핑 규칙을 JSON으로 내보내기/가져오기 (토큰 제외)
- [x] **키보드 중심 워크플로:** `/` 검색 포커스, `1`/`2`/`3` 뷰 전환, `r` 전체 동기화, `j`/`k` + `Enter` 테이블 탐색 및 문서 열기
- [x] **로컬 IDE 바로 열기:** `vscode://`, `cursor://`, `windsurf://` 프로토콜 및 로컬 루트 경로 설정 지원
- [x] **Lighthouse & SEO 최적화:** Performance/Accessibility/Best Practices/SEO 100점 달성 (`robots.txt`, `sitemap.xml`, `manifest.webmanifest`, JSON-LD, 코드 스플리팅, 보안 헤더)

### Track B. 정보 밀도 · 문서 리더 · 다중 저장소 확장 (v1.2 · Zero-Backend 유지) — 완료
- [x] **다중 계정 / 조직 PAT 지원:** 개인 계정과 조직 저장소를 함께 추적할 수 있도록 토큰 프로필 여러 개 등록
- [x] **비-Node 저장소 스택 자동 감지:** `pyproject.toml`, `Cargo.toml`, `go.mod`, `Dockerfile`, `wrangler.toml` 등 자동 매핑
- [x] **경량 GitHub 상태 신호:** 최근 GitHub Actions CI 상태(주얼 도트) 및 열린 PR/이슈 수 표시
- [x] **문서 리더 사용성 강화:** 코드 블록 원클릭 복사, 긴 문서 목차(TOC) 점프, `SPEC.md` Frontmatter 템플릿 복사 버튼

### Track C. 멀티 디바이스 동기화 · 공개 포트폴리오 (v2.0) — 구현 완료 (Cloudflare D1 바인딩 · 실사용 검증 대기)
- [ ] **선택적 멀티 디바이스 동기화:** Cloudflare Workers + D1 기반 메타데이터 캐시 및 Allowlist 공유
- [ ] **GitHub Webhook 자동 갱신:** 푸시 시 서버 캐시 자동 업데이트
- [ ] **읽기 전용 공개 포트폴리오 모드:** `public: true` 프로젝트만 선별해 외부 공유 페이지로 노출
