import { IconAlertCircle, IconCheck, IconCopy, IconLoader2, IconRefresh } from "@tabler/icons-react";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { IconButton } from "@/ui/icon-button";
import { Modal } from "@/ui/modal";
import { Scroll } from "@/ui/scroll";
import { Select } from "@/ui/select";
import {
  fetchActivityWithTitles,
  formatActivityKind,
  formatActivityTimestamp,
} from "@/ui/settings/bridge/bridge-activity-helpers";
import type { activity } from "@/wailsjs/go/models";

interface BridgeLogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LIMIT_OPTIONS = [
  { value: "25", label: "Last 25" },
  { value: "50", label: "Last 50" },
  { value: "100", label: "Last 100" },
];

export const BridgeLogModal: React.FC<BridgeLogModalProps> = ({ isOpen, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState("50");
  const [entries, setEntries] = useState<activity.Entry[]>([]);
  const [titles, setTitles] = useState<Map<string, string>>(() => new Map());
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const loadActivity = useCallback(async (count: number) => {
    setLoading(true);
    try {
      const result = await fetchActivityWithTitles(count);
      setEntries(result.entries);
      setTitles(result.titles);
    } catch {
      toast.error("Failed to load activity");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void loadActivity(Number(limit));
  }, [isOpen, limit, loadActivity]);

  const handleCopyError = async (entry: activity.Entry) => {
    if (!entry.message) return;
    try {
      await navigator.clipboard.writeText(entry.message);
      setCopiedId(entry.id);
      toast.success("Error copied");
      window.setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1500);
    } catch {
      toast.error("Failed to copy error");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Activity"
      className="max-w-[820px] w-[92vw]"
      headerAccessory={<span className="text-xs text-composer-text-muted tabular-nums">{entries.length} entries</span>}
      headerActions={
        <div className="flex items-center gap-2">
          <Select value={limit} onChange={setLimit} options={LIMIT_OPTIONS} />
          <Button size="sm" variant="ghost" hasIcon onClick={() => void loadActivity(Number(limit))} disabled={loading}>
            {loading ? <IconLoader2 size={14} className="animate-spin" /> : <IconRefresh size={14} />}
            Refresh
          </Button>
        </div>
      }
      bodyClassName="p-0"
    >
      <Scroll className="h-[460px]">
        {loading && entries.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-composer-text-muted gap-2 py-12">
            <IconLoader2 size={14} className="animate-spin" />
            Loading activity…
          </div>
        ) : entries.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-composer-text-muted py-12">
            No bridge activity recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-(--divider)">
            {entries.map((entry) => {
              const isOk = entry.status === "ok";
              const isError = entry.status === "error";
              const displayTitle = titles.get(entry.video_id) ?? entry.video_id;

              return (
                <div
                  key={entry.id}
                  className="grid grid-cols-[20px_112px_minmax(140px,1fr)_minmax(0,1.2fr)_28px_auto] items-center gap-3 px-5 py-3 text-[13px] hover:bg-white/[0.025] transition-colors"
                >
                  <span className="flex items-center justify-center">
                    {isOk ? (
                      <IconCheck size={15} className="text-composer-positive" />
                    ) : isError ? (
                      <IconAlertCircle size={15} className="text-composer-text-muted" />
                    ) : (
                      <IconLoader2 size={14} className="animate-spin text-composer-accent-text" />
                    )}
                  </span>

                  <span className="text-composer-text-muted truncate">{formatActivityKind(entry.kind)}</span>

                  <span className="font-medium text-composer-text truncate" title={displayTitle}>
                    {displayTitle}
                  </span>

                  <span className="text-xs text-composer-text-muted truncate" title={entry.message || undefined}>
                    {isError ? entry.message : ""}
                  </span>

                  <span className="flex items-center justify-center">
                    {isError && entry.message && (
                      <IconButton
                        label="Copy error"
                        variant="ghost"
                        onClick={() => void handleCopyError(entry)}
                        icon={
                          copiedId === entry.id ? (
                            <IconCheck size={14} className="text-composer-positive" />
                          ) : (
                            <IconCopy size={14} />
                          )
                        }
                        className="size-7 text-composer-text-muted hover:text-composer-text"
                      />
                    )}
                  </span>

                  <span className="font-mono text-xs text-composer-text-muted tabular-nums whitespace-nowrap text-right">
                    {formatActivityTimestamp(entry.started_at)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Scroll>
    </Modal>
  );
};
