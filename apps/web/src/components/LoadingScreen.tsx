"use client";

import { useEffect, useState, type CSSProperties } from "react";

const MIN_DISPLAY_MS = 650;
const HARD_TIMEOUT_MS = 2500;
const FADE_DURATION_MS = 320;
const OUTLINE_SPRITE_URL = "/images/harn-bill-runner-outline-8f.png";

type SpriteLoadState = "idle" | "loaded" | "error";

let cachedSpriteState: SpriteLoadState = "idle";
let spritePreloadPromise: Promise<SpriteLoadState> | null = null;

function preloadOutlineSprite(): Promise<SpriteLoadState> {
  if (typeof window === "undefined") {
    return Promise.resolve("idle");
  }
  if (cachedSpriteState === "loaded" || cachedSpriteState === "error") {
    return Promise.resolve(cachedSpriteState);
  }
  if (!spritePreloadPromise) {
    spritePreloadPromise = new Promise<SpriteLoadState>((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        cachedSpriteState = "loaded";
        resolve("loaded");
      };
      img.onerror = () => {
        cachedSpriteState = "error";
        resolve("error");
      };
      img.src = OUTLINE_SPRITE_URL;
    });
  }
  return spritePreloadPromise;
}

export interface OutlineMascotLoaderProps {
  size?: number;
  inverted?: boolean;
  className?: string;
}

export function OutlineMascotLoader({
  size = 144,
  inverted = false,
  className = "",
}: OutlineMascotLoaderProps) {
  const [imageFailed, setImageFailed] = useState(
    () => cachedSpriteState === "error",
  );

  useEffect(() => {
    let active = true;
    void preloadOutlineSprite().then((state) => {
      if (active && state === "error") {
        setImageFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (imageFailed) {
    const strokeColor = inverted ? "#FFFFFF" : "#141615";
    return (
      <span
        aria-hidden="true"
        className={`harnbill-runner-fallback inline-flex shrink-0 items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 96 96"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="16"
            y="16"
            width="64"
            height="64"
            rx="22"
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
          />
          <circle
            cx="48"
            cy="31"
            r="6"
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
          />
          <rect
            x="28"
            y="44"
            width="40"
            height="8"
            rx="4"
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
          />
          <circle
            cx="48"
            cy="65"
            r="6"
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`harnbill-runner-sprite ${
        inverted ? "harnbill-runner-sprite--inverted" : ""
      } ${className}`}
      style={{ "--runner-size": `${size}px` } as CSSProperties}
    />
  );
}

export function LoadingScreen() {
  const [visible, setVisible] = useState(true);
  const [fadingOut, setFadingOut] = useState(false);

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
      <OutlineMascotLoader size={144} />
    </div>
  );
}

export default LoadingScreen;
