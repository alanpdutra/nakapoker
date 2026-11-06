import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RoomProvider } from './lib/room';
import { Toasts } from './components/Toasts';
import { Spinner } from './components/ui';
import { Home } from './pages/Home';
import { Room } from './pages/Room';
import './index.css';

// A mesa e a tela de entrada carregam de imediato; relatorios e graficos
// (recharts) so entram quando alguem realmente abre essas paginas.
const NewSession = lazy(() =>
  import('./pages/NewSession').then((m) => ({ default: m.NewSession })),
);
const Report = lazy(() => import('./pages/Report').then((m) => ({ default: m.Report })));
const Indicators = lazy(() =>
  import('./pages/Indicators').then((m) => ({ default: m.Indicators })),
);

function PageFallback() {
  return (
    <div className="grid h-screen place-items-center text-ink-500">
      <Spinner />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <RoomProvider>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/nova" element={<NewSession />} />
            <Route path="/sala/:code" element={<Room />} />
            <Route path="/relatorio/:sessionId" element={<Report />} />
            <Route path="/indicadores" element={<Indicators />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <Toasts />
      </RoomProvider>
    </BrowserRouter>
  </StrictMode>,
);
