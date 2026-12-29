# Repo Cockpit

여러 개인 앱 프로젝트를 병렬로 개발·운영할 때, 각 GitHub 저장소에 흩어진 **개발 단계, 우선순위, 목표 시점, 기술 스택, 설계 문서(`SPEC.md`, `DESIGN.md`, `ROADMAP.md`, `DEPLOY.md`, `README.md`)**를 한 화면에서 조감하는 Local-First 읽기 전용 대시보드입니다.

## 주요 기능

- **Zero-Backend / Local-First:** 읽기 전용 GitHub Fine-grained PAT를 브라우저 로컬에만 저장하고, 수집한 메타데이터와 마크다운 문서를 `IndexedDB`에 캐싱해 오프라인·새로고침 시 즉시 렌더링합니다.
- **자동 추출 + `SPEC.md` Frontmatter 파싱:** `package.json` 의존성에서 기술 스택을 자동 매핑하고, `SPEC.md` YAML Frontmatter에서 `stage`, `priority`, `target_window`, `tools`, `infra`, `deploy_url`, `next_action`을 파싱합니다. (미존재 시 `untracked` / `P2` / `Backlog` 자동 Fallback)
- **3가지 마스터 뷰:** 마스터 테이블(필터·정렬·검색), 단계별 보드(WIP 동시 진행 경고), 타임라인(`target_window` 기준 그룹화)을 상단 탭으로 즉시 전환합니다.
- **통합 문서 리더:** 우측 슬라이드 패널에서 저장소의 마크다운 문서를 GFM 포맷(Raw HTML 차단)으로 열람하고, `[GitHub에서 수정]` 버튼으로 웹 편집 화면으로 바로 이동합니다.

## 로컬 실행

```bash
npm install
npm run dev
```

브라우저에서 **`http://localhost:5173/`** 로 접속하세요. (`index.html`을 `file://`로 직접 열면 Vite 모듈 스크립트가 로드되지 않습니다.)

## 프로덕션 빌드

```bash
npm run build
npm run preview
```

Cloudflare Pages 정적 배포 시 빌드 명령어는 `npm run build`, 출력 디렉터리는 `dist`입니다.
