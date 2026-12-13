import "@/App.css";
import { BrowserRouter, HashRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsProvider, useSettings } from "@/lib/settings";
import Library from "@/pages/Library";
import Workspace from "@/pages/Workspace";
import Mobile from "@/pages/Mobile";
import Plan from "@/pages/Plan";
import Live from "@/pages/Live";
import AiPage from "@/pages/AiPage";
import Intercom from "@/pages/Intercom";
import BrandPage from "@/pages/BrandPage";
import ReliabilityPage from "@/pages/ReliabilityPage";
import HelpPage from "@/pages/HelpPage";

function Shell() {
  const { theme } = useSettings();
  const Router = window.location.protocol === "file:" ? HashRouter : BrowserRouter;
  return (
    <>
      <Router>
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/p/:pid" element={<Workspace />} />
          <Route path="/p/:pid/s/:sid" element={<Workspace />} />
          <Route path="/m/*" element={<Mobile />} />
          <Route path="/p/:pid/plan" element={<Plan />} />
          <Route path="/p/:pid/live" element={<Live />} />
          <Route path="/p/:pid/ai" element={<AiPage />} />
          <Route path="/p/:pid/intercom" element={<Intercom />} />
          <Route path="/p/:pid/brand" element={<BrandPage />} />
          <Route path="/p/:pid/reliability" element={<ReliabilityPage />} />
          <Route path="/help" element={<HelpPage />} />
        </Routes>
      </Router>
      <Toaster theme={theme} position="bottom-right" richColors closeButton />
    </>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <TooltipProvider delayDuration={300}>
        <Shell />
      </TooltipProvider>
    </SettingsProvider>
  );
}
