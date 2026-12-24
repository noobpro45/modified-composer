import { useBridgeConfig } from "@/hooks/use-bridge-config";
import { useSettingsStore } from "@/stores/settings";
import { BridgeLogModal } from "@/ui/settings/bridge-log-modal";
import { BridgeActivitySection } from "@/ui/settings/bridge/bridge-activity-section";
import { BridgeCookiesSection } from "@/ui/settings/bridge/bridge-cookies-section";
import { BridgeDiagnosticsSection } from "@/ui/settings/bridge/bridge-diagnostics-section";
import { BridgeLibraryModal } from "@/ui/settings/bridge/bridge-library-modal";
import { BridgeNetworkingSection } from "@/ui/settings/bridge/bridge-networking-section";
import { BridgeServiceSection } from "@/ui/settings/bridge/bridge-service-section";
import { BridgeStorageSection } from "@/ui/settings/bridge/bridge-storage-section";
import { BridgeYtdlpSection } from "@/ui/settings/bridge/bridge-ytdlp-section";
import { LibrarySize, ThumbCacheSize } from "@/wailsjs/go/app/App";
import { IconLoader2 } from "@tabler/icons-react";
import type React from "react";
import { useEffect, useState } from "react";

export const NativeBridgeControls: React.FC = () => {
  const {
    config,
    loaded,
    saveStatus,
    serverStatus,
    cookiesStatus,
    bridgeVersion,
    ytdlpVersion,
    librarySize,
    thumbCacheSize,
    update,
    toggleServer,
    chooseDir,
    uploadCookies,
    removeCookies,
    setCookiesEnabled,
    setPreferPremiumAudio,
    verifyCookies,
    openLogFile,
    openLogFolder,
    forceUpdateYtdlp,
  } = useBridgeConfig();

  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const [updatedSizes, setUpdatedSizes] = useState<{ library: number; thumbs: number } | null>(null);

  const refreshCacheSizes = async () => {
    try {
      const [library, thumbs] = await Promise.all([LibrarySize(), ThumbCacheSize()]);
      setUpdatedSizes({ library, thumbs });
    } catch (error) {
      console.warn("[BridgeStorage] failed to refresh cache sizes", error);
    }
  };

  const isServerRunning = serverStatus === "running";

  useEffect(() => {
    if (loaded && isServerRunning !== useSettingsStore.getState().experiments.youtubeBridge) {
      useSettingsStore.getState().set("experiments", {
        ...useSettingsStore.getState().experiments,
        youtubeBridge: isServerRunning,
      });
    }
  }, [loaded, isServerRunning]);

  if (!loaded || !config) {
    return (
      <div className="py-4 text-xs text-composer-text-muted flex items-center gap-2">
        <IconLoader2 size={14} className="animate-spin" />
        Connecting to Composer Bridge backend…
      </div>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-(--divider) text-composer-text">
      <BridgeServiceSection
        config={config}
        serverStatus={serverStatus}
        onToggleServer={() => void toggleServer()}
        update={update}
      />

      <BridgeActivitySection onOpenAll={() => setIsLogModalOpen(true)} />

      <BridgeYtdlpSection
        config={config}
        bridgeVersion={bridgeVersion}
        ytdlpVersion={ytdlpVersion}
        onForceUpdateYtdlp={forceUpdateYtdlp}
        update={update}
      />

      <BridgeCookiesSection
        cookiesStatus={cookiesStatus}
        preferPremiumAudio={config.prefer_premium_audio}
        onUploadCookies={uploadCookies}
        onRemoveCookies={removeCookies}
        onSetCookiesEnabled={setCookiesEnabled}
        onSetPreferPremiumAudio={setPreferPremiumAudio}
        onVerifyCookies={verifyCookies}
      />

      <BridgeStorageSection
        config={config}
        librarySize={updatedSizes ? updatedSizes.library : librarySize}
        thumbCacheSize={updatedSizes ? updatedSizes.thumbs : thumbCacheSize}
        onChooseDir={chooseDir}
        onOpenLibrary={() => setIsLibraryModalOpen(true)}
        update={update}
      />

      <BridgeNetworkingSection config={config} update={update} />

      <BridgeDiagnosticsSection
        config={config}
        onOpenLogFile={openLogFile}
        onOpenLogFolder={openLogFolder}
        update={update}
      />

      {saveStatus === "saving" && (
        <div className="pt-2 text-right text-xs text-composer-text-muted">Saving changes…</div>
      )}

      <BridgeLogModal isOpen={isLogModalOpen} onClose={() => setIsLogModalOpen(false)} />
      <BridgeLibraryModal
        isOpen={isLibraryModalOpen}
        onClose={() => setIsLibraryModalOpen(false)}
        listenPort={config.listen_port}
        onChanged={() => void refreshCacheSizes()}
      />
    </div>
  );
};
