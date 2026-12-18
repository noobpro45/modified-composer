import { AudioEngine } from "@/audio/audio-engine";
import { useAutoSeparate } from "@/hooks/useAutoSeparate";
import { useDiscordPresence } from "@/hooks/useDiscordPresence";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useImportFromHash } from "@/hooks/useImportFromHash";
import { useImportFromLinkedFiles } from "@/hooks/useImportFromLinkedFiles";
import { useImportFromQuery } from "@/hooks/useImportFromQuery";
import { useImportFromUnisonLyric } from "@/hooks/useImportFromUnisonLyric";
import { useImportFromYouTube } from "@/hooks/useImportFromYouTube";
import { useLanguageAutoRefresh } from "@/hooks/useLanguageAutoRefresh";
import { useLaunchQueue } from "@/hooks/useLaunchQueue";
import { useMcpBridge } from "@/hooks/useMcpBridge";
import { useMusicBrainzMatch } from "@/hooks/useMusicBrainzMatch";
import { usePanicRecovery } from "@/hooks/usePanicRecovery";
import { usePersistence } from "@/hooks/usePersistence";
import { usePitchTrack } from "@/hooks/usePitchTrack";
import { useShortcutPresetIntro } from "@/hooks/useShortcutPresetIntro";
import { useSpaceHabitHint } from "@/hooks/useSpaceHabitHint";
import { usePlacementBlockedNotice } from "@/hooks/usePlacementBlockedNotice";
import { useSplitInAllInstancesNotice } from "@/hooks/useSplitInAllInstancesNotice";
import { useProjectChannel } from "@/hooks/useProjectChannel";
import { useProjectShortcuts } from "@/hooks/useProjectShortcuts";
import { useResolveYouTubeTunnel } from "@/hooks/useResolveYouTubeTunnel";
import { useSaveShortcut } from "@/hooks/useSaveShortcut";
import { useUnisonFeatures } from "@/hooks/unison/useUnisonFeatures";
import { useStorageMaintenance } from "@/hooks/useStorageMaintenance";
import { useVocalOnsetSnapPoints } from "@/hooks/useVocalOnsetSnapPoints";
import { appQueryClient } from "@/lib/app-query-client";
import { wireFrameLoop } from "@/lib/frame-loop-wiring";
import { isExternalHttpUrl, openExternalUrl } from "@/lib/open-external-url";
import { commitAllPendingDeletions } from "@/lib/pending-deletions";
import { useAudioStore } from "@/stores/audio";
import { useConfirmStore } from "@/stores/confirm-store";
import { useProjectStore } from "@/stores/project";
import { useUIStore } from "@/stores/ui";
import { GuideCard } from "@/tour/guide-card";
import { useTour } from "@/tour/use-tour";
import { useRangePlayback } from "@/views/timeline/use-range-playback";
import "@/tour/tour-theme.css";
import { AppHeader } from "@/ui/app-header";
import { HelpModal } from "@/ui/help-modal";
import { OverlayHosts } from "@/ui/overlay-hosts";
import { APP_SETTING_LINK_HOST, SettingLinkContext } from "@/ui/setting-link-context";
import { SettingsModal } from "@/ui/settings-modal";
import { EDITOR_PATH, LIBRARY_PATH, screenForPath } from "@/utils/app-routes";
import { isDesktop } from "@/utils/platform";
import { EditorScreen } from "@/views/editor-screen";
import { LibraryScreen } from "@/views/library/library-screen";
import { LyricsImportModalHost } from "@/views/lyrics-import-modal/lyrics-import-modal-host";
import { UnisonScreen } from "@/views/unison/unison-screen";
import { QueryClientProvider } from "@tanstack/react-query";
import { LazyMotion, domAnimation } from "motion/react";
import { Activity, useCallback, useEffect, useEffectEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

// -- Constants ----------------------------------------------------------------

const TOUR_START_DELAY_MS = 500;

// -- Shell --------------------------------------------------------------------

const MusicBrainzWarmup: React.FC = () => {
  useMusicBrainzMatch(null, false);
  return null;
};

const AppShell: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const screen = screenForPath(pathname);
  const isEditor = screen === "editor";
  const unisonEnabled = useUnisonFeatures().enabled;
  const [unisonVisited, setUnisonVisited] = useState(screen === "unison");
  if (screen === "unison" && !unisonVisited) setUnisonVisited(true);
  const setActiveTab = useProjectStore((s) => s.setActiveTab);
  const source = useAudioStore((s) => s.source);
  const helpOpen = useUIStore((s) => s.helpOpen);
  const helpLocation = useUIStore((s) => s.helpLocation);
  const helpSession = useUIStore((s) => s.helpSession);
  const settingsSession = useUIStore((s) => s.settingsSession);
  const openHelp = useUIStore((s) => s.openHelp);
  const closeHelp = useUIStore((s) => s.closeHelp);
  const [tourRequested, setTourRequested] = useState(false);
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const openSettings = useUIStore((s) => s.openSettings);
  const closeSettings = useUIStore((s) => s.closeSettings);
  const openBestPractices = useCallback(() => openHelp("best-practices"), [openHelp]);
  const { resumeOrStartTour, guideCard, skipGuideCard } = useTour({
    onOpenBestPractices: openBestPractices,
  });
  const resumeTourLater = useEffectEvent(() => resumeOrStartTour());
  if (!isEditor && tourRequested) setTourRequested(false);

  useEffect(() => {
    if (!isEditor || !tourRequested) return;
    const timer = setTimeout(() => {
      setTourRequested(false);
      resumeTourLater();
    }, TOUR_START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isEditor, tourRequested]);

  useEffect(() => wireFrameLoop(), []);

  useEffect(() => {
    if (isEditor) return;
    useAudioStore.getState().setIsPlaying(false);
    useUIStore.getState().setProjectSwitcherOpen(false);
  }, [isEditor]);

  useEffect(
    () => () => {
      void commitAllPendingDeletions();
    },
    [],
  );

  const isDirty = useProjectStore((s) => s.isDirty);
  useEffect(() => {
    if (typeof window !== "undefined" && window.go?.app?.App?.SetHasUnsavedChanges) {
      window.go.app.App.SetHasUnsavedChanges(isDirty);
    }
  }, [isDirty]);

  useEffect(() => {
    if (!isDesktop()) return;
    const eventsOn = window.runtime?.EventsOn;
    if (!eventsOn) return;
    const cancel = eventsOn("bridge:request-close", () => {
      useConfirmStore
        .getState()
        .open({
          title: "Unsaved changes",
          description: "You have unsaved changes. Discard and quit?",
          confirmLabel: "Discard and quit",
          variant: "destructive",
        })
        .then((confirmed) => {
          if (!confirmed) return;
          window.go?.app?.App?.MarkQuitting();
          window.runtime?.Quit();
        });
    });
    return () => cancel();
  }, []);

  useEffect(() => {
    if (!isDesktop()) return;
    const handleExternalLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.target !== "_blank" || !isExternalHttpUrl(anchor.href)) return;
      event.preventDefault();
      openExternalUrl(anchor.href);
    };
    document.addEventListener("click", handleExternalLinkClick);
    return () => document.removeEventListener("click", handleExternalLinkClick);
  }, []);

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    let timerId: number | null = null;

    const checkStartup = () => {
      if (cancelled) return;
      const app = window.go?.app?.App;
      if (!app?.GetStartupProjectFilePath) {
        timerId = window.setTimeout(checkStartup, 50);
        return;
      }

      app.GetStartupProjectFilePath().then(async (path: string) => {
        if (!path || cancelled) return;
        try {
          const text = await app.ReadProjectFile(path);
          const { parseProjectFileContents } = await import("@/lib/project-file-read");
          const { importProjectContents } = await import("@/lib/project-import");
          const contents = parseProjectFileContents(text);
          const id = await importProjectContents(contents);
          if (id && !cancelled) {
            navigate(EDITOR_PATH);
          }
        } catch (e) {
          console.error("Failed to load startup project:", e);
        }
      });
    };

    checkStartup();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [navigate]);

  usePersistence();
  useStorageMaintenance();
  useLanguageAutoRefresh();
  useSplitInAllInstancesNotice();
  usePlacementBlockedNotice();
  useMcpBridge(isEditor);
  useRangePlayback();
  useProjectChannel();
  useProjectShortcuts(isEditor);
  useSaveShortcut(isEditor);
  useImportFromHash();
  useImportFromLinkedFiles();
  useResolveYouTubeTunnel();
  useImportFromQuery();
  useImportFromYouTube();
  useImportFromUnisonLyric();
  useLaunchQueue();
  usePanicRecovery();
  useAutoSeparate();
  useDiscordPresence(screen);
  useDocumentTitle(screen);
  useVocalOnsetSnapPoints();
  usePitchTrack();
  useSpaceHabitHint(isEditor);
  useShortcutPresetIntro(isEditor);

  const setHelpOpenCb = useCallback((open: boolean) => (open ? openHelp() : closeHelp()), [openHelp, closeHelp]);
  const setSettingsOpenCb = useCallback(
    (open: boolean) => (open ? openSettings() : closeSettings()),
    [openSettings, closeSettings],
  );

  useGlobalShortcuts({
    setActiveTab,
    setHelpOpen: setHelpOpenCb,
    setSettingsOpen: setSettingsOpenCb,
    editorActive: isEditor,
  });

  const startTourFromHeader = useCallback(() => {
    if (isEditor) {
      resumeOrStartTour();
      return;
    }
    setTourRequested(true);
    navigate(EDITOR_PATH);
  }, [isEditor, resumeOrStartTour, navigate]);

  return (
    <div data-screen={screen} className="flex flex-col h-screen bg-composer-bg-dark text-composer-text">
      <MusicBrainzWarmup />
      <AppHeader
        screen={screen}
        onSettingsOpen={() => openSettings()}
        onHelpOpen={() => openHelp()}
        onTourStart={startTourFromHeader}
      />
      <HelpModal
        key={`help-${helpSession}`}
        isOpen={helpOpen}
        initialSection={helpLocation.section}
        initialScrollTop={helpLocation.scrollTop}
        initialQuery={helpLocation.query}
        onClose={closeHelp}
      />
      <SettingsModal key={`settings-${settingsSession}`} isOpen={settingsOpen} onClose={closeSettings} />
      <Activity mode={screen === "library" ? "visible" : "hidden"}>
        <LibraryScreen />
      </Activity>
      {unisonVisited && unisonEnabled && (
        <Activity mode={screen === "unison" ? "visible" : "hidden"}>
          <UnisonScreen />
        </Activity>
      )}
      {screen === "unison" && !unisonEnabled && <Navigate to={LIBRARY_PATH} replace />}
      <Activity mode={isEditor ? "visible" : "hidden"}>
        <EditorScreen />
      </Activity>
      {source && <AudioEngine />}
      <GuideCard state={guideCard} onSkip={skipGuideCard} />
    </div>
  );
};

// -- App ------------------------------------------------------------------------
const App: React.FC = () => (
  <QueryClientProvider client={appQueryClient}>
    <LazyMotion features={domAnimation} strict>
      <SettingLinkContext value={APP_SETTING_LINK_HOST}>
        <AppShell />
        <LyricsImportModalHost />
        <OverlayHosts />
      </SettingLinkContext>
    </LazyMotion>
  </QueryClientProvider>
);
// -- Exports ------------------------------------------------------------------
export { App };
