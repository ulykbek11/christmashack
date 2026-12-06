import { lazy, Suspense, useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./lib/api";
import { AuthProvider, useAuth } from "./lib/auth";
import { PENDING_JOIN, readStartParam } from "./lib/format";
import { I18nProvider } from "./lib/i18n";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { SetupScreen, Snow, Splash, ToastProvider } from "./components/ui";
import { ChatPage } from "./pages/Chat";
import { GroupPage } from "./pages/Group";
import { HomePage } from "./pages/Home";
import { JoinPage } from "./pages/Join";
import { LoginPage } from "./pages/Login";
import { NewGroupPage } from "./pages/NewGroup";
import { ProfilePage } from "./pages/Profile";

const StoryPage = lazy(() => import("./pages/Story").then((m) => ({ default: m.StoryPage })));
const PublicStoryPage = lazy(() => import("./pages/Story").then((m) => ({ default: m.PublicStoryPage })));

function Private({ children }: { children: JSX.Element }) {
  const { session, booting } = useAuth();
  if (booting) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  return children;
}

function InviteCatcher() {
  const { session, booting } = useAuth();
  const navigate = useNavigate();
  const ran = useRef(false);

  useEffect(() => {
    if (booting || !session || !supabase || ran.current) return;
    const code = readStartParam();
    if (!code) return;
    if (sessionStorage.getItem("santa.consumedStart") === code) return;
    ran.current = true;
    sessionStorage.setItem("santa.consumedStart", code);
    api<{ groupId: string }>("/api/groups/global/draw", { action: "join_group", code })
      .then((res) => {
        localStorage.removeItem(PENDING_JOIN);
        navigate(`/g/${res.groupId}`, { replace: true });
      })
      .catch(() => {
        // Group may already be drawn or user can review on home
      });
  }, [booting, session, navigate]);

  return null;
}

function Shell() {
  return (
    <>
      <Snow />
      <div className="app-frame">
        <InviteCatcher />
        <Suspense fallback={<Splash />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route path="/" element={<Private><HomePage /></Private>} />
            <Route path="/new" element={<Private><NewGroupPage /></Private>} />
            <Route path="/g/:id" element={<Private><GroupPage /></Private>} />
            <Route path="/g/:id/chat/:assignmentId" element={<Private><ChatPage /></Private>} />
            <Route path="/g/:id/story" element={<Private><StoryPage /></Private>} />
            <Route path="/s/:token" element={<PublicStoryPage />} />
            <Route path="/me" element={<Private><ProfilePage /></Private>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </div>
    </>
  );
}

export default function App() {
  if (!supabaseConfigured) {
    return (
      <AuthProvider>
        <I18nProvider>
          <SetupScreen />
        </I18nProvider>
      </AuthProvider>
    );
  }
  return (
    <AuthProvider>
      <I18nProvider>
        <ToastProvider>
          <BrowserRouter>
            <Shell />
          </BrowserRouter>
        </ToastProvider>
      </I18nProvider>
    </AuthProvider>
  );
}
