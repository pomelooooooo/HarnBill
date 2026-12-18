"use client";

import { useEffect, useState } from "react";

const MIN_DISPLAY_MS = 650;
const HARD_TIMEOUT_MS = 2500;
const FADE_DURATION_MS = 320;
const SPRITE_URL = "/images/harn-bill-runner-8f.png";

export function LoadingScreen() {
  const [visible, setVisible] = useState(true);
  const [fadingOut, setFadingOut] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const startTime = Date.now();
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let unmountTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;
    let dismissed = false;

    const beginDismiss = () => {
      if (dismissed) return;
      dismissed = true;
      setFadingOut(true);
      unmountTimer = setTimeout(() => {
        setVisible(false);
      }, FADE_DURATION_MS);
    };

    const scheduleAfterReady = () => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, MIN_DISPLAY_MS - elapsed);
      fadeTimer = setTimeout(beginDismiss, remaining);
    };

    hardTimer = setTimeout(beginDismiss, HARD_TIMEOUT_MS);

    if (document.readyState === "complete") {
      scheduleAfterReady();
    } else {
      window.addEventListener("load", scheduleAfterReady, { once: true });
    }

    return () => {
      window.removeEventListener("load", scheduleAfterReady);
      if (fadeTimer) clearTimeout(fadeTimer);
      if (unmountTimer) clearTimeout(unmountTimer);
      if (hardTimer) clearTimeout(hardTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Loading"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#FFFFFF] harnbill-loading-screen ${
        fadingOut ? "harnbill-loading-screen--hidden" : ""
      }`}
    >
      {/* Preload sprite sheet and detect load failure for graceful SVG fallback */}
      {!imageFailed && (
        <img
          src={SPRITE_URL}
          alt=""
          aria-hidden="true"
          onError={() => setImageFailed(true)}
          className="pointer-events-none absolute h-0 w-0 opacity-0"
        />
      )}

      {!imageFailed ? (
        <div
          aria-hidden="true"
          className="harnbill-runner-sprite"
        />
      ) : (
        <div
          aria-hidden="true"
          className="harnbill-runner-fallback flex h-[144px] w-[144px] items-center justify-center"
        >
          <svg
            width="96"
            height="96"
            viewBox="0 0 96 96"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect x="16" y="16" width="64" height="64" rx="22" fill="#2EA63A" />
            <circle cx="48" cy="31" r="6.5" fill="#FFFFFF" />
            <rect x="27" y="43" width="42" height="10" rx="5" fill="#FFFFFF" />
            <circle cx="48" cy="65" r="6.5" fill="#FFFFFF" />
          </svg>
        </div>
      )}
    </div>
  );
}

export default LoadingScreen;
