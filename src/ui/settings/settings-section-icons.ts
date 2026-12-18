import type { SettingsSectionId } from "@/stores/settings-catalog";
import type { ModalNavSection } from "@/ui/modal-nav-layout";
import {
  IconAlertTriangle,
  IconBrandDiscord,
  IconClock,
  IconCloudUpload,
  IconCpu,
  IconDeviceFloppy,
  IconFileText,
  IconGrain,
  IconKeyboard,
  IconLayoutRows,
  IconMagnet,
  IconPalette,
  IconPencilCog,
  IconPlayerPlayFilled,
  IconPlugConnected,
  IconServer,
  IconSettings,
} from "@tabler/icons-react";

// -- Icons ---------------------------------------------------------------------

const SETTINGS_SECTION_ICONS: Record<SettingsSectionId, ModalNavSection["icon"]> = {
  changed: IconPencilCog,
  general: IconSettings,
  theme: IconPalette,
  shortcuts: IconKeyboard,
  confirmations: IconAlertTriangle,
  unison: IconCloudUpload,
  discord: IconBrandDiscord,
  lyrics: IconFileText,
  playback: IconPlayerPlayFilled,
  sync: IconClock,
  timeline: IconLayoutRows,
  snap: IconMagnet,
  spectrum: IconGrain,
  storage: IconDeviceFloppy,
  models: IconCpu,
  bridge: IconServer,
  advanced: IconPlugConnected,
};

// -- Exports -------------------------------------------------------------------

export { SETTINGS_SECTION_ICONS };
