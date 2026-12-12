import { useState } from "react";
import { format, parseISO, isValid } from "date-fns";
import { nl, enGB } from "date-fns/locale";
import { CalendarDays, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { useSettings, useT } from "@/lib/settings";

// Deadline picker with the app language's calendar (Dutch: dd-MM-yyyy, week starts on Monday). Value stays ISO yyyy-MM-dd.
export function DateField({ value, onChange, testid, className = "w-40" }) {
  const { lang } = useSettings();
  const t = useT();
  const [open, setOpen] = useState(false);
  const locale = lang === "nl" ? nl : enGB;
  const d = value ? parseISO(String(value).slice(0, 10)) : null;
  const ok = d && isValid(d);
  const pick = (x) => { setOpen(false); onChange(x ? format(x, "yyyy-MM-dd") : null); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={`flex h-8 items-center rounded-md border border-input bg-transparent text-xs ${className}`}>
        <PopoverTrigger asChild>
          <button type="button" data-testid={testid} className="flex h-full flex-1 items-center gap-1.5 px-2 text-left">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
            <span data-testid={`${testid}-value`} className={ok ? "" : "text-muted-foreground"}>{ok ? format(d, "dd-MM-yyyy", { locale }) : t("No deadline")}</span>
          </button>
        </PopoverTrigger>
        {ok && <button type="button" aria-label={t("Clear")} data-testid={`${testid}-clear`} onClick={() => pick(null)} className="px-1.5 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
      </div>
      <PopoverContent className="w-auto p-0" align="start" data-testid={`${testid}-popover`}>
        <Calendar mode="single" selected={ok ? d : undefined} defaultMonth={ok ? d : undefined} onSelect={pick} locale={locale} weekStartsOn={1} initialFocus />
        <div className="flex justify-between border-t p-2">
          <Button size="sm" variant="ghost" className="h-7 text-xs" data-testid={`${testid}-today`} onClick={() => pick(new Date())}>{t("Today")}</Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs" data-testid={`${testid}-none`} onClick={() => pick(null)}>{t("No deadline")}</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
