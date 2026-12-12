import { useEffect, useState } from "react";
import { Crosshair } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { http, notifyError } from "@/lib/api";
import { STATUS } from "./ReviewList";

export function ReviewQueue({ ws, close }) {
  const { t, sid, catMap } = ws;
  const [rows, setRows] = useState([]);
  useEffect(() => { http.get(`/scripts/${sid}/review-queue`).then((r) => setRows(r.data)).catch((e) => notifyError(e, t)); }, [sid, t]);
  const place = (m) => { close(); ws.setSelected({ type: "mark", ids: [m.id] }); ws.setMoving(m.id); toast(t("Click the new position in the script to re-anchor {n}", { n: m.display })); };
  return (
    <div className="max-h-[52vh] divide-y overflow-auto rounded border" data-testid="review-queue">
      {rows.map((m) => (
        <div key={m.id} className="flex items-center gap-3 p-2 text-xs" data-testid={`queue-row-${m.id}`}>
          <span className="w-20 font-mono font-semibold" style={{ color: catMap[m.category_id]?.color }}>{m.display}</span>
          <span className={`rounded px-1.5 py-0.5 font-mono uppercase ${STATUS[m.anchor_review === "orphan" ? "orphan" : "review"]}`}>{t(m.anchor_review)}</span>
          <span className="min-w-0 flex-1 truncate">{m.title} <span className="text-muted-foreground">“{m.anchor?.quote}”</span></span>
          <Button size="sm" variant="outline" className="h-7 text-xs" data-testid={`queue-place-${m.id}`} onClick={() => place(m)}><Crosshair className="mr-1 h-3.5 w-3.5" />{t("Place again")}</Button>
        </div>
      ))}
      {!rows.length && <p className="p-4 text-sm text-muted-foreground" data-testid="review-queue-empty">{t("Nothing to review — every Mark is anchored in the active version.")}</p>}
    </div>
  );
}
