---
title: "Repo Cockpit"
stage: "live"
priority: "P0"
target_window: "2027-01"
tools: ["VS Code", "Antigravity"]
infra: ["Cloudflare Pages", "GitHub REST API"]
deploy_url: "https://repo-cockpit.goguma.app"
public: true
next_action: "v1.1 실사용 고도화 (project.meta.json, 단축키, 설정 백업, IDE 링크)"
---

# SPEC.md — 개인용 다중 앱 개발 조종석 (Repo Cockpit)

## 1. 개요 및 목적
여러 개의 개인 앱 프로젝트를 병렬로 개발·운영할 때, 각 저장소에 흩어진 **개발 단계, 시간적 우선순위, 기술 스택, 개발 툴, 설계 문서(`SPEC.md`, `DESIGN.md`, `ROADMAP.md`, `DEPLOY.md`)**를 단일 화면에서 조감(Bird's-eye view)하기 위한 Local-First 읽기 전용 대시보드입니다.

### 핵심 원칙
* **Single Source of Truth (GitHub):** 별도 외부 DB에 프로젝트 정보를 복제하지 않고, GitHub 저장소의 코드와 마크다운 문서를 유일한 원본으로 삼습니다.
* **Read-Only First:** 앱 내부에서 커밋이나 문서 수정을 하지 않아 Git 충돌(Merge Conflict)과 쓰기 권한 보안 리스크를 원천 차단합니다.
* **Zero-Backend / Local-First:** 별도 서버 없이 브라우저가 GitHub API와 직접 통신하고, 결과를 로컬(IndexedDB)에 캐싱합니다.

### v1.0 비목표 (Non-Goals)
1차 MVP에서는 아래 기능을 의도적으로 제외합니다.
* 앱 내부 마크다운 편집 및 GitHub 직접 커밋
* Cloudflare Workers / D1 기반의 백엔드 동기화 및 Webhook
* 팀 협업, 다중 사용자 권한 관리, 세부 이슈(Issue) 트래킹
* 배포 서버 상태 모니터링(Health Check) 및 API 비용 자동 집계

---

## 2. 기술 스택 및 아키텍처
* **Frontend:** React, TypeScript, Vite, Tailwind CSS
* **Local Storage:** IndexedDB (저장소 목록, 파싱된 메타데이터, 마크다운 문서 캐싱) + LocalStorage (UI 필터 상태 및 설정)
* **External API:** GitHub REST API v3 (인증 헤더에 사용자 개인 Fine-grained PAT 사용)
* **Markdown Parser:** `gray-matter` (또는 경량 YAML Frontmatter 파서) + 마크다운 렌더러 (`marked` 또는 `react-markdown` + GFM 지원)
* **Hosting:** Cloudflare Pages (정적 배포)

---

## 3. 데이터 수집 및 파싱 규격

### 3.1 자동 추출 항목 (Zero-Config)
저장소에 별도 설정 파일이 없어도 GitHub API로 자동 수집하는 항목입니다.
* **기본 정보:** 저장소명, 설명(`description`), 공개 여부(`private`), 기본 브랜치, HTML URL
* **활성도:** 최근 푸시 일시(`pushed_at`), 최신 커밋 메시지 1건
* **기술 스택 추론:** 루트 `package.json`의 `dependencies` / `devDependencies`를 읽어 주요 키워드(예: `react`, `vite`, `tailwindcss`, `tiptap`, `wrangler` 등)를 표준 태그로 자동 매핑

### 3.2 메타데이터 규격 (`SPEC.md` YAML Frontmatter)
코드만으로 파악할 수 없는 공정·우선순위 정보는 각 저장소 루트(또는 `/docs`)의 `SPEC.md` 최상단 YAML Frontmatter에서 추출합니다.

```yaml
---
title: "앱 표시 이름"             # 미지정 시 GitHub 저장소명 사용
stage: "mvp"                    # idea | spec | mvp | beta | live | paused
priority: "P0"                  # P0(집중) | P1(다음) | P2(대기)
target_window: "2027-01"        # YYYY-MM 또는 YYYY-Qn 형식 (미지정 시 Backlog)
tools: ["VS Code", "Copilot"]   # 사용 개발 툴 / AI 에이전트
infra: ["Cloudflare Pages"]     # 호스팅 및 DB 인프라
deploy_url: "https://..."       # 실제 배포 주소
next_action: "다음 실행 작업 1줄"  # 현재 막힌 지점 또는 다음 할 일
---
```

* Fallback 규칙: SPEC.md가 없거나 Frontmatter 파싱에 실패하더라도 앱이 멈추지 않고, stage: "untracked", priority: "P2"로 분류해 목록에 정상 표시합니다.

### 3.3 통합 문서 수집 대상

저장소 루트(또는 /docs 폴더)에서 아래 파일 존재 여부를 확인해 원문을 캐싱합니다.

* SPEC.md (기능 명세)
* DESIGN.md (UI/UX 및 아키텍처 설계)
* ROADMAP.md (공정 및 마일스톤)
* DEPLOY.md (배포 절차 및 환경 변수 가이드)
* README.md (기본 개요)

## 4. 화면 구성 및 핵심 기능 (Desktop-First)

넓은 데스크톱 화면에서 한눈에 스캔할 수 있는 단순하고 여백이 살아있는 레이아웃을 기준으로 합니다.

### 4.1 초기 설정 및 동기화 (Settings)
* **GitHub PAT 입력**: 읽기 전용(Contents: Read-only, Metadata: Read-only) Fine-grained PAT를 브라우저 로컬에만 저장.
* **대상 저장소 선택 (Allowlist)**: 계정의 전체 저장소 중 대시보드에 추적할 저장소만 체크박스로 선택 (실험용·포크 저장소 제외).
* **수동 동기화 버튼**: [전체 동기화] 및 개별 저장소 [새로고침] 제공. 상단에 마지막 동기화 시각과 남은 GitHub API Rate Limit 표시.
* **데이터 초기화**: 로컬에 저장된 토큰과 캐시를 한 번에 삭제하는 버튼 제공.

### 4.2 메인 뷰 전환 (3개 탭)

동일한 캐시 데이터를 상단 탭으로 즉시 전환합니다.

**마스터 테이블 뷰 (기본)**:
컬럼: 앱 이름 | 단계(Stage) | 우선순위 | 목표 시점 | 스택 & 인프라 | 개발 툴 | 최근 커밋 | Next Action | 링크
기능: 단계·우선순위·스택별 필터링, 최근 커밋일/우선순위 기준 정렬, 텍스트 검색.
단계별 보드 뷰 (Stage Board):
Idea → Spec → MVP → Beta → Live → Paused 컬럼으로 카드 배치.
WIP(동시 진행) 경고: MVP 단계이거나 P0 우선순위인 앱이 3개 이상일 경우 상단에 시각적 주의 표시.
타임라인 뷰 (Schedule):
target_window 기준(예: 2027-01, 2027-02, 2027-Q2, Backlog)으로 그룹화해 시간적 우선순위와 일정 겹침 여부 확인.

### 4.3 통합 문서 리더 (Project Detail)

테이블 행이나 카드를 클릭하면 상세 화면(또는 넓은 슬라이드 패널)이 열립니다.

상단 메타 요약: 스택, 인프라, 개발 툴, 최근 커밋 메시지, next_action.
문서 탭: 저장소에 존재하는 마크다운 파일(SPEC, DESIGN, ROADMAP, DEPLOY, README)만 탭으로 활성화하여 깔끔한 타이포그래피로 렌더링.
행동 단절 해소 액션 바:
[GitHub에서 이 파일 수정]: 해당 마크다운 파일의 GitHub 웹 편집 URL(.../edit/main/SPEC.md)을 새 탭으로 열기.
[저장소 열기] / [배포 사이트 열기] 바로가기 버튼.

## 5. 보안 및 성능 요구사항
토큰 격리: PAT는 어떠한 외부 서버로도 전송하지 않으며, 오직 api.github.com 요청 헤더에만 사용합니다.
API 호출 최적화: GitHub API의 ETag / If-None-Match 조건부 요청을 활용해 변경되지 않은 저장소나 파일은 304 Not Modified로 처리하여 Rate Limit 소모와 로딩 시간을 최소화합니다.
오프라인/저대역폭 대응: 앱 실행 시 네트워크 요청을 기다리지 않고 IndexedDB에 캐시된 데이터를 즉시 렌더링한 뒤, 사용자가 동기화를 누를 때만 갱신합니다.

## 6. MVP 완료 기준 (Definition of Done)

본인의 GitHub Fine-grained PAT를 입력해 실제 저장소 3개 이상을 연동하고 목록을 불러온다.
SPEC.md Frontmatter가 있는 저장소와 없는 저장소가 모두 오류 없이 테이블·보드·타임라인 뷰에 표시된다.
특정 저장소를 클릭해 SPEC.md를 비롯한 마크다운 문서를 읽고, [GitHub에서 수정] 버튼으로 해당 파일 편집 화면으로 바로 이동할 수 있다.
새로고침 후에도 IndexedDB 캐시를 통해 오프라인 상태에서 마지막 동기화 데이터가 1초 이내에 렌더링된다.
Cloudflare Pages에 정적 배포되어 정상 동작한다.

---

### 설계 단계에서 점검할 객관적 트레이드오프 3가지

위 `SPEC.md`는 1~2일 안에 MVP를 완성하는 데 최적화되어 있지만, 구현 전에 아래 세 가지 선택의 장단점을 짚고 넘어가는 편이 좋습니다.

1. **`SPEC.md` Frontmatter vs. 별도 `project.meta.json`:**
   * 위 명세는 파일 수를 늘리지 않기 위해 `SPEC.md` 상단 YAML Frontmatter를 채택했습니다.
   * **단점:** GitHub 웹에서 `SPEC.md`를 열었을 때 상단에 YAML 표가 노출되고, YAML 들여쓰기 실수 한 번으로 파싱이 깨질 수 있습니다. 파싱 안정성과 AI 코딩 툴의 자동 갱신 편의성을 더 중시한다면 `project.meta.json`으로 분리하는 편이 더 견고합니다.
2. **브라우저 내 PAT 저장의 보안 경계:**
   * Local-First 구조상 PAT를 `LocalStorage`나 `IndexedDB`에 저장하면 같은 브라우저 내 악성 확장 프로그램이나 XSS 취약점에 노출될 위험이 이론적으로 존재합니다.
   * **완화책:** 토큰 발급 시 반드시 **Read-only(읽기 전용)** 권한만 부여하고, 마크다운 렌더링 시 HTML 직접 삽입(Raw HTML)을 차단(Sanitize)하는 규칙을 지켜야 합니다.
3. **저장소별 파일 위치 차이:**
   * 프로젝트마다 `SPEC.md`가 루트에 있기도 하고 `/docs/SPEC.md`에 있기도 합니다. 두 경로를 모두 탐색하면 API 호출 수가 2배로 늘어날 수 있으므로, `Git Trees API`로 저장소 파일 목록을 한 번에 받아온 뒤 경로를 매칭하는 방식으로 구현하는 것이 Rate Limit과 속도 면에서 훨씬 유리합니다.

