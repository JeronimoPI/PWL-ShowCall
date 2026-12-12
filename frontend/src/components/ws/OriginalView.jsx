import { useMemo, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { useWs } from "@/pages/Workspace";
import { useSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/api";
import { AnnotationLayer } from "./AnnotationLayer";
import { MarkPill, useSize } from "./common";

pdfjs.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL}/pdf.worker.min.mjs`;
const BASE_W = 800;

function PageSurface({ page, children }) {
  const ws = useWs();
  const [setRef, size] = useSize();
  const placing = ws.tool === "mark" || !!ws.moving;
  const points = ws.scriptMarks.filter((m) => m.anchor?.type === "point" && (m.anchor.page || 1) === page);
  const textMarks = ws.scriptMarks.filter((m) => m.anchor?.type === "text" && m.anchor.page === page);
  const click = (e) => {
    if (!placing) return;
    const r = e.currentTarget.getBoundingClientRect();
    ws.placeMark({ type: "point", page, x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4) });
  };
  return (
    <div id={`page-${page}`} className="relative mx-auto mb-8 w-fit" data-testid={`original-page-${page}`}>
      <div ref={setRef} className="relative shadow-2xl">
        {children}
        <div className={`absolute inset-0 z-10 ${placing ? "cursor-crosshair" : "pointer-events-none"}`} onClick={click} data-testid={`page-click-layer-${page}`} />
        {points.map((m) => (
          <div key={m.id} className="absolute z-30 -translate-x-1/2 -translate-y-1/2 text-[15px]" style={{ left: `${m.anchor.x * 100}%`, top: `${m.anchor.y * 100}%` }}><MarkPill m={m} /></div>
        ))}
        {size.w > 0 && <AnnotationLayer surface="original" page={page} w={size.w} h={size.h} />}
      </div>
      {textMarks.length > 0 && (
        <div className="absolute -right-24 top-0 flex w-20 flex-col items-start gap-1 text-[15px]" data-testid={`page-margin-${page}`}>{textMarks.map((m) => <MarkPill key={m.id} m={m} />)}</div>
      )}
      <p className="mt-1 text-center font-mono text-[10px] text-muted-foreground">p. {page}</p>
    </div>
  );
}

export function OriginalView() {
  const ws = useWs();
  const s = useSettings();
  const [pages, setPages] = useState(0);
  const width = BASE_W * s.zoom;
  const url = fileUrl(ws.script.id);
  const file = useMemo(() => ({ url }), [url]);
  if (ws.script.format === "image") {
    return (
      <div className="px-28 py-10" data-testid="original-view">
        <PageSurface page={1}><img src={url} alt={ws.script.name} style={{ width }} className="block select-none" draggable={false} /></PageSurface>
      </div>
    );
  }
  return (
    <div className="px-28 py-10" data-testid="original-view">
      <Document file={file} onLoadSuccess={({ numPages }) => setPages(numPages)} loading={<p className="text-center font-mono text-xs">…</p>}
        error={<p className="text-center text-sm text-destructive" data-testid="pdf-error">ERR_0x1011 · {ws.t("PDF could not be rendered")}</p>}>
        {Array.from({ length: pages }, (_, i) => (
          <PageSurface key={i} page={i + 1}><Page pageNumber={i + 1} width={width} renderAnnotationLayer={false} /></PageSurface>
        ))}
      </Document>
    </div>
  );
}
