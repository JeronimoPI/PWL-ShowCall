import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { Logo } from "@/components/Brand";

export function PageHeader({ pid, eyebrow, title, children, logoUrl }) {
  return (
    <header className="flex items-center gap-3 border-b px-4 py-2">
      <Link to={`/p/${pid}`} data-testid="page-back-btn" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></Link>
      {logoUrl && <img src={logoUrl} alt="" className="h-7 max-w-[120px] object-contain" data-testid="page-logo" />}
      <div className="min-w-0 flex-1">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="truncate text-lg font-semibold" data-testid="page-title">{title}</h1>
      </div>
      {children}
    </header>
  );
}
