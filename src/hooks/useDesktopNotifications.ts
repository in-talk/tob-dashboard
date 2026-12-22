import { useCallback, useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Level-1 desktop notifications for the admin bell.
//
// "Level 1" = OS pop-up + sound fired from client JS whenever a NEW notification
// shows up in the bell's SWR poll, as long as a dashboard tab is alive (focused,
// background, or minimised). It does NOT cover the fully-closed-tab case — that
// would need a service worker + Web Push (Level 2).
//
// This hook owns three things:
//   1. The browser Notification permission + the user's on/off preferences
//      (desktop pop-ups, sound), persisted in localStorage.
//   2. A `lastSeenId` high-water mark, also persisted, so we only pop for things
//      that arrived after the last time this browser saw the bell — never a
//      burst of old notifications on first load or on reload.
//   3. `notify(newItems)` which actually shows the OS notification(s) + plays
//      the chime, with a summary when several land at once.
// ---------------------------------------------------------------------------

const PREFS_KEY = "tob-notif-desktop-prefs-v1";
const LASTSEEN_KEY = "tob-notif-last-seen-id-v1";
const SOUND_SRC = "/audio/notification.wav";

// Browsers won't queue more than a couple of corner pop-ups usefully; past this
// we collapse into a single "N new notifications" summary instead of spamming.
const MAX_INDIVIDUAL_POPUPS = 3;

export type DesktopPermission = "default" | "granted" | "denied" | "unsupported";

type Prefs = {
  enabled: boolean; // desktop pop-ups turned on by the user
  sound: boolean; // play the chime alongside the pop-up
};

const DEFAULT_PREFS: Prefs = { enabled: false, sound: true };

// Minimal shape this hook needs from a notification — kept local so the hook
// doesn't couple to the full AppNotification type.
export type NotifyItem = {
  id: number;
  title: string;
  body?: string | null;
  severity?: string;
};

function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    /* corrupt / blocked storage — fall through to defaults */
  }
  return DEFAULT_PREFS;
}

function currentPermission(): DesktopPermission {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission as DesktopPermission;
}

export function useDesktopNotifications() {
  const [permission, setPermission] = useState<DesktopPermission>("default");
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);

  // High-water mark of the largest notification id this browser has already
  // seen. `null` until we've initialised from the first fetched batch, so the
  // first poll can baseline silently instead of popping everything.
  const lastSeenRef = useRef<number | null>(null);
  // One reusable Audio element — constructed lazily on the client only.
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Hydrate permission + prefs + lastSeen on mount (client only).
  useEffect(() => {
    setPermission(currentPermission());
    setPrefs(readPrefs());
    try {
      const raw = window.localStorage.getItem(LASTSEEN_KEY);
      if (raw != null) {
        const n = Number(raw);
        if (Number.isFinite(n)) lastSeenRef.current = n;
      }
    } catch {
      /* ignore */
    }
  }, []);

  const persistPrefs = useCallback((next: Prefs) => {
    setPrefs(next);
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const persistLastSeen = useCallback((id: number) => {
    lastSeenRef.current = id;
    try {
      window.localStorage.setItem(LASTSEEN_KEY, String(id));
    } catch {
      /* ignore */
    }
  }, []);

  // Turn desktop pop-ups on: must be called from a user gesture so the browser
  // actually shows the permission prompt. Returns the resulting permission.
  const enable = useCallback(async (): Promise<DesktopPermission> => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPermission("unsupported");
      return "unsupported";
    }
    let perm = Notification.permission as DesktopPermission;
    if (perm === "default") {
      try {
        perm = (await Notification.requestPermission()) as DesktopPermission;
      } catch {
        perm = Notification.permission as DesktopPermission;
      }
    }
    setPermission(perm);

    // Prime the audio element on this gesture so later background plays are
    // allowed by autoplay policy (a short muted play+pause unlocks it).
    if (!audioRef.current) {
      try {
        audioRef.current = new Audio(SOUND_SRC);
        audioRef.current.volume = 0.6;
      } catch {
        /* ignore */
      }
    }
    try {
      const a = audioRef.current;
      if (a) {
        a.muted = true;
        await a.play().catch(() => {});
        a.pause();
        a.currentTime = 0;
        a.muted = false;
      }
    } catch {
      /* ignore — sound just won't be unlocked */
    }

    persistPrefs({ ...readPrefs(), enabled: perm === "granted" });
    return perm;
  }, [persistPrefs]);

  const disable = useCallback(() => {
    persistPrefs({ ...readPrefs(), enabled: false });
  }, [persistPrefs]);

  const setSound = useCallback(
    (on: boolean) => {
      persistPrefs({ ...readPrefs(), sound: on });
    },
    [persistPrefs]
  );

  const playChime = useCallback(() => {
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio(SOUND_SRC);
        audioRef.current.volume = 0.6;
      }
      const a = audioRef.current;
      a.currentTime = 0;
      void a.play().catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  const active = prefs.enabled && permission === "granted";

  // Called by the bell on every fetched batch. `items` are the notifications
  // that already passed the user's filter (newest-first or any order — we key
  // off id, not position). Pops only the ones with id > lastSeen.
  const notify = useCallback(
    (items: NotifyItem[]) => {
      if (!items.length) return;

      const maxId = items.reduce((m, n) => (n.id > m ? n.id : m), 0);

      // First batch this browser has ever seen: baseline silently so we never
      // blast a wall of pop-ups for pre-existing notifications.
      if (lastSeenRef.current == null) {
        persistLastSeen(maxId);
        return;
      }

      const since = lastSeenRef.current;
      const fresh = items
        .filter((n) => n.id > since)
        .sort((a, b) => a.id - b.id);

      // Always advance the high-water mark, even when alerts are off, so turning
      // alerts on later doesn't retroactively pop a backlog.
      if (maxId > since) persistLastSeen(maxId);

      if (!fresh.length || !active) return;

      if (prefs.sound) playChime();

      try {
        if (fresh.length <= MAX_INDIVIDUAL_POPUPS) {
          for (const n of fresh) {
            const note = new Notification(n.title || "New notification", {
              body: n.body ?? undefined,
              icon: "/favicon.ico",
              tag: `tob-notif-${n.id}`, // de-dupe if the same id re-fires
            });
            note.onclick = () => {
              window.focus();
              note.close();
            };
          }
        } else {
          const note = new Notification(`${fresh.length} new notifications`, {
            body: "Open the dashboard to review them.",
            icon: "/favicon.ico",
            tag: "tob-notif-summary",
          });
          note.onclick = () => {
            window.focus();
            note.close();
          };
        }
      } catch {
        /* Notification construction can throw on some platforms — ignore */
      }
    },
    [active, prefs.sound, playChime, persistLastSeen]
  );

  return {
    permission,
    enabled: prefs.enabled,
    soundEnabled: prefs.sound,
    active,
    enable,
    disable,
    setSound,
    notify,
    /** Fire a test pop-up + chime so the user can confirm it works. */
    test: () => {
      if (prefs.sound) playChime();
      try {
        if (permission === "granted") {
          const note = new Notification("Desktop alerts are on", {
            body: "You'll get a pop-up like this when a new notification arrives.",
            icon: "/favicon.ico",
            tag: "tob-notif-test",
          });
          note.onclick = () => {
            window.focus();
            note.close();
          };
        }
      } catch {
        /* ignore */
      }
    },
  };
}
