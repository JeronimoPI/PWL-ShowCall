import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import App from "@/App";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

// PWA shell for the mobile client only (F15). Service workers need a secure context (https or localhost).
if ("serviceWorker" in navigator && window.isSecureContext && window.location.pathname.startsWith("/m")) {
  navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
}
if (window.location.pathname.startsWith("/m")) {
  const l = document.createElement("link");
  l.rel = "manifest";
  l.href = "/manifest.webmanifest";
  document.head.appendChild(l);
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
