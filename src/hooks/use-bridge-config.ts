import {
  BridgeStatus,
  BridgeVersion,
  CookiesState,
  ForceYtdlpUpdate,
  GetConfig,
  LibrarySize,
  OpenLogFile,
  OpenLogFolder,
  RemoveCookies,
  SaveConfig,
  SetCookiesEnabled,
  SetPreferPremiumAudio,
  ShowDirectoryDialog,
  StartServer,
  StopServer,
  SupportsAutostart,
  ThumbCacheSize,
  UploadCookies,
  VerifyCookies,
  YtdlpVersion,
} from "@/wailsjs/go/app/App";
import type { app, config, ytdlp } from "@/wailsjs/go/models";
import { isDesktop } from "@/utils/platform";
import { useCallback, useEffect, useRef, useState } from "react";

const SAVE_DEBOUNCE_MS = 300;

type SaveStatus = "idle" | "saving" | "saved" | "error";

interface UseBridgeConfigResult {
  config: config.Config | null;
  loaded: boolean;
  saveStatus: SaveStatus;
  serverStatus: string;
  cookiesStatus: app.CookiesStatus | null;
  bridgeVersion: string;
  ytdlpVersion: string;
  autostartSupported: boolean;
  librarySize: number | null;
  thumbCacheSize: number | null;
  update<K extends keyof config.Config>(key: K, value: config.Config[K]): void;
  toggleServer(): Promise<void>;
  chooseDir(key: "download_dir" | "data_dir"): Promise<void>;
  uploadCookies(content: string): Promise<void>;
  removeCookies(): Promise<void>;
  setCookiesEnabled(enabled: boolean): Promise<void>;
  setPreferPremiumAudio(enabled: boolean): Promise<void>;
  verifyCookies(): Promise<ytdlp.VerifyResult | null>;
  openLogFile(): Promise<void>;
  openLogFolder(): Promise<void>;
  forceUpdateYtdlp(): Promise<string>;
}

export function useBridgeConfig(): UseBridgeConfigResult {
  const [cfg, setCfg] = useState<config.Config | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [serverStatus, setServerStatus] = useState<string>("unknown");
  const [cookiesStatus, setCookiesStatus] = useState<app.CookiesStatus | null>(null);
  const [bridgeVersion, setBridgeVersion] = useState("");
  const [ytdlpVersion, setYtdlpVersion] = useState("");
  const [autostartSupported, setAutostartSupported] = useState(true);
  const [librarySize, setLibrarySize] = useState<number | null>(null);
  const [thumbCacheSize, setThumbCacheSize] = useState<number | null>(null);

  const cfgRef = useRef<config.Config | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const saveSeqRef = useRef(0);

  const isDesktopApp = isDesktop();

  const refreshStatus = useCallback(() => {
    if (!isDesktopApp || !window.go?.app?.App) return;
    BridgeStatus()
      .then((state) => setServerStatus(state.server))
      .catch(() => setServerStatus("unknown"));
    CookiesState()
      .then((status) => setCookiesStatus(status))
      .catch(() => setCookiesStatus(null));
  }, [isDesktopApp]);

  useEffect(() => {
    if (!isDesktopApp) return;

    let cancelled = false;
    let timerId: number | null = null;
    let unlisten: (() => void) | undefined;

    const init = () => {
      if (cancelled) return;
      if (!window.go?.app?.App) {
        timerId = window.setTimeout(init, 50);
        return;
      }

      GetConfig()
        .then((loaded) => {
          if (cancelled) return;
          setCfg(loaded);
          cfgRef.current = loaded;
        })
        .catch((err) => {
          if (!cancelled) console.error("GetConfig failed", err);
        });

      BridgeVersion()
        .then((v) => !cancelled && setBridgeVersion(v))
        .catch((err) => console.error("BridgeVersion failed", err));
      YtdlpVersion()
        .then((v) => !cancelled && setYtdlpVersion(v))
        .catch((err) => console.error("YtdlpVersion failed", err));
      SupportsAutostart()
        .then((v) => !cancelled && setAutostartSupported(v))
        .catch((err) => console.error("SupportsAutostart failed", err));
      LibrarySize()
        .then((v) => !cancelled && setLibrarySize(v))
        .catch((err) => console.error("LibrarySize failed", err));
      ThumbCacheSize()
        .then((v) => !cancelled && setThumbCacheSize(v))
        .catch((err) => console.error("ThumbCacheSize failed", err));

      refreshStatus();

      const events = window.runtime?.EventsOn;
      if (events) {
        unlisten = events("bridge:status", () => {
          if (!cancelled) refreshStatus();
        });
      }
    };

    init();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      unlisten?.();
    };
  }, [isDesktopApp, refreshStatus]);

  const persist = useCallback((next: config.Config) => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = window.setTimeout(() => {
      setSaveStatus("saving");
      const seq = ++saveSeqRef.current;
      SaveConfig(next)
        .then(() => {
          if (seq === saveSeqRef.current) setSaveStatus("saved");
        })
        .catch((err) => {
          console.error("SaveConfig failed", err);
          if (seq === saveSeqRef.current) setSaveStatus("error");
        });
    }, SAVE_DEBOUNCE_MS);
  }, []);

  const syncLocalField = useCallback(<K extends keyof config.Config>(key: K, value: config.Config[K]) => {
    if (!cfgRef.current) return;
    const next = { ...cfgRef.current, [key]: value } as config.Config;
    cfgRef.current = next;
    setCfg(next);
  }, []);

  const update = useCallback(
    <K extends keyof config.Config>(key: K, value: config.Config[K]) => {
      if (!cfgRef.current) return;
      const next = { ...cfgRef.current, [key]: value } as config.Config;
      cfgRef.current = next;
      setCfg(next);
      persist(next);
    },
    [persist],
  );

  const toggleServer = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return;
    try {
      if (serverStatus === "running") {
        await StopServer();
      } else {
        await StartServer();
      }
      refreshStatus();
    } catch (err) {
      console.error("Failed to toggle bridge server:", err);
    }
  }, [isDesktopApp, serverStatus, refreshStatus]);

  const chooseDir = useCallback(
    async (key: "download_dir" | "data_dir") => {
      if (!isDesktopApp || !window.go?.app?.App) return;
      try {
        const selected = await ShowDirectoryDialog(cfgRef.current?.[key] || "");
        if (selected) update(key, selected);
      } catch (err) {
        console.error("Failed to choose directory:", err);
      }
    },
    [isDesktopApp, update],
  );

  const uploadCookies = useCallback(
    async (content: string) => {
      if (!isDesktopApp || !window.go?.app?.App) return;
      await UploadCookies(content);
      syncLocalField("cookies_enabled", true);
      refreshStatus();
    },
    [isDesktopApp, refreshStatus, syncLocalField],
  );

  const removeCookies = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return;
    await RemoveCookies();
    syncLocalField("cookies_enabled", false);
    refreshStatus();
  }, [isDesktopApp, refreshStatus, syncLocalField]);

  const setCookiesEnabled = useCallback(
    async (enabled: boolean) => {
      if (!isDesktopApp || !window.go?.app?.App) return;
      await SetCookiesEnabled(enabled);
      syncLocalField("cookies_enabled", enabled);
      refreshStatus();
    },
    [isDesktopApp, refreshStatus, syncLocalField],
  );

  const setPreferPremiumAudio = useCallback(
    async (enabled: boolean) => {
      if (!isDesktopApp || !window.go?.app?.App) return;
      await SetPreferPremiumAudio(enabled);
      syncLocalField("prefer_premium_audio", enabled);
      refreshStatus();
    },
    [isDesktopApp, refreshStatus, syncLocalField],
  );

  const verifyCookies = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return null;
    return VerifyCookies();
  }, [isDesktopApp]);

  const openLogFile = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return;
    await OpenLogFile();
  }, [isDesktopApp]);

  const openLogFolder = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return;
    await OpenLogFolder();
  }, [isDesktopApp]);

  const forceUpdateYtdlp = useCallback(async () => {
    if (!isDesktopApp || !window.go?.app?.App) return "";
    await ForceYtdlpUpdate();
    const version = await YtdlpVersion().catch(() => "");
    if (version) setYtdlpVersion(version);
    return version;
  }, [isDesktopApp]);

  return {
    config: cfg,
    loaded: cfg !== null,
    saveStatus,
    serverStatus,
    cookiesStatus,
    bridgeVersion,
    ytdlpVersion,
    autostartSupported,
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
  };
}
