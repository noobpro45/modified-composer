import { IconAlertCircle, IconCheck, IconLoader2 } from "@tabler/icons-react";
import type React from "react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/ui/button";
import {
  fetchActivityWithTitles,
  formatActivityKind,
  formatActivityTimestamp,
} from "@/ui/settings/bridge/bridge-activity-helpers";
import type { activity } from "@/wailsjs/go/models";

interface BridgeActivitySectionProps {
  onOpenAll: () => void;
}

const PREVIEW_LIMIT = 5;

export const BridgeActivitySection: React.FC<BridgeActivitySectionProps> = ({ onOpenAll }) => {
  const headingId = useId();
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<activity.Entry[]>([]);
  const [titles, setTitles] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    fetchActivityWithTitles(PREVIEW_LIMIT)
      .then((result) => {
        if (cancelled) return;
        setEntries(result.entries);
        setTitles(result.titles);
      })
      .catch((error: unknown) => {
        console.warn("[BridgeActivity] failed to load recent activity", error);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section aria-labelledby={headingId} className="pb-4">
      <div className="flex items-center justify-between mt-[18px] mb-2.5">
        <h3 id={headingId} className="text-xs font-semibold text-(--muted) select-none">
          Recent Activity
        </h3>
        <Button size="sm" variant="ghost" onClick={onOpenAll} className="h-6 px-2 text-xs text-composer-accent-text">
          View all
        </Button>
      </div>

      <div className="rounded-md bg-(--well) border border-(--edge) overflow-hidden">
        {loading ? (
          <div className="flex items-center gap-2 px-3 py-3 text-xs text-composer-text-muted">
            <IconLoader2 size={14} className="animate-spin" />
            Loading activity…
          </div>
        ) : entries.length === 0 ? (
          <div className="px-3 py-3 text-xs text-composer-text-muted">No bridge activity recorded yet.</div>
        ) : (
          <div className="divide-y divide-(--divider)">
            {entries.map((entry) => {
              const isOk = entry.status === "ok";
              const isError = entry.status === "error";
              const displayTitle = titles.get(entry.video_id) ?? entry.video_id;

              return (
                <div
                  key={entry.id}
                  className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 hover:bg-white/[0.025] transition-colors"
                >
                  <span className="flex items-center justify-center">
                    {isOk ? (
                      <IconCheck size={14} className="text-composer-positive" />
                    ) : isError ? (
                      <IconAlertCircle size={14} className="text-composer-text-muted" />
                    ) : (
                      <IconLoader2 size={13} className="animate-spin text-composer-accent-text" />
                    )}
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[13px] font-medium text-composer-text truncate" title={displayTitle}>
                      {displayTitle}
                    </span>
                    <span className="text-[11px] text-composer-text-muted truncate">
                      {formatActivityKind(entry.kind)}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-(--muted) tabular-nums whitespace-nowrap">
                    {formatActivityTimestamp(entry.started_at)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
