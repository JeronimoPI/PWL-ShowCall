import "@/App.css";
import { BrowserRouter, HashRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsProvider, useSettings } from "@/lib/settings";
import Library from "@/pages/Library";
import Workspace from "@/pages/Workspace";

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
