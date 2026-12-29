import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// 오프라인 실행용 Service Worker는 프로덕션 빌드에서만 등록한다.
// (개발 서버는 해시 없는 모듈을 그때그때 변환해서 주기 때문에 캐시하면 오히려 꼬인다.)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err: unknown) => {
      console.warn('Service Worker 등록 실패:', err);
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
