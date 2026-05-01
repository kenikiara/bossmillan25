// Audio + desktop-notification helpers.
//
// Audio: tones generated with the Web Audio API at runtime — no asset bundling.
// Desktop: standard Notification API. Browsers require permission to be granted
// in response to a user gesture; we expose requestNotificationPermission()
// which the AlertSettings UI calls when the user toggles desktop notifications on.

let audioContext: AudioContext | null = null;

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  audioContext = new Ctor();
  return audioContext;
}

// Play a short two-note ping. `tier` shapes the pitch:
//   high   → bright, two ascending notes (great signal)
//   medium → single mid-note
//   low    → softer, single low note
export function playSignalTone(tier: 'high' | 'medium' | 'low' = 'medium') {
  const ac = ctx();
  if (!ac) return;
  // Browsers suspend the AudioContext until a user gesture; resume defensively.
  if (ac.state === 'suspended') ac.resume().catch(() => {});

  const now = ac.currentTime;
  const config = tier === 'high'
    ? { freqs: [880, 1320], duration: 0.18, gain: 0.08 }
    : tier === 'medium'
    ? { freqs: [660], duration: 0.16, gain: 0.06 }
    : { freqs: [440], duration: 0.20, gain: 0.05 };

  config.freqs.forEach((f, i) => {
    const start = now + i * 0.10;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    osc.connect(gain);
    gain.connect(ac.destination);

    // ADSR-ish envelope to avoid the click of an abrupt start/stop
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(config.gain, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + config.duration);

    osc.start(start);
    osc.stop(start + config.duration + 0.02);
  });
}

// Returns the current permission state without asking the user.
export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

// Asks the user. Browsers allow this only in response to a user gesture, so
// always call this from a click handler.
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') return Notification.permission;
  return await Notification.requestPermission();
}

// Show a desktop notification. Optional onClick fires when the user clicks the
// notification — we use this to focus the tab and route to the right page.
export function showDesktopNotification({
  title,
  body,
  tag,
  onClick,
}: {
  title: string;
  body: string;
  tag?: string;            // groups same-key notifications so we don't spam
  onClick?: () => void;
}): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const n = new Notification(title, { body, tag, silent: true /* we play our own tone */ });
    if (onClick) {
      n.onclick = () => {
        try { window.focus(); } catch { /* ignore */ }
        onClick();
        n.close();
      };
    }
    // Auto-close after 8s — most desktops do this anyway, but guarantee it
    setTimeout(() => { try { n.close(); } catch { /* ignore */ } }, 8000);
    return true;
  } catch {
    return false;
  }
}

// Pick a tier from a 0-1 confidence score
export function tierFromConfidence(c: number): 'high' | 'medium' | 'low' {
  if (c >= 0.85) return 'high';
  if (c >= 0.70) return 'medium';
  return 'low';
}
