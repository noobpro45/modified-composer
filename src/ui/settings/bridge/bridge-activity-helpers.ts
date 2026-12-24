import { ListTracks, RecentActivity } from "@/wailsjs/go/app/App";
import type { activity } from "@/wailsjs/go/models";

const KIND_LABELS: Record<string, string> = {
  audio_download: "Audio download",
  audio_stream: "Audio stream",
  thumb_download: "Thumbnail",
};

function formatActivityKind(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replaceAll("_", " ");
}

function formatActivityTimestamp(raw: number): string {
  if (!raw) return "";
  const ms = raw > 1e12 ? raw : raw * 1000;
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec >= 0 && diffSec < 60) return "just now";
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec >= 3600 && diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function fetchActivityWithTitles(
  count: number,
): Promise<{ entries: activity.Entry[]; titles: Map<string, string> }> {
  const [rows, tracks] = await Promise.all([RecentActivity(count), ListTracks().catch(() => [])]);
  const titles = new Map<string, string>();
  for (const track of tracks ?? []) {
    if (track.video_id && track.title) titles.set(track.video_id, track.title);
  }
  return { entries: rows ?? [], titles };
}

export { fetchActivityWithTitles, formatActivityKind, formatActivityTimestamp };
