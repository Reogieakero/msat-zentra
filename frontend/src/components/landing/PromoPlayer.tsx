"use client";

import * as React from "react";
import { Volume2, VolumeX, Play, Pause } from "lucide-react";
import styles from "./PromoPlayer.module.css";

const VIDEO_SRC = "/Zentra%20Promo%20Vercel.mp4";

/**
 * 48-second product film, framed for the hero. The film autoplays as soon as
 * it is in view: sound is the default intent (`soundOn`), but browsers refuse
 * audible autoplay before a gesture, so the film starts muted and unmutes on
 * the visitor's first interaction anywhere outside the player controls. The
 * muted fallback never flips the sound-off intent; a manual mute does.
 *
 * The film plays while the frame is in view and pauses when it scrolls away,
 * so the soundtrack never runs off-screen. A manual pause sticks.
 */
export function PromoPlayer({
  className,
  hideStatus = false,
}: {
  className?: string;
  /** Full-bleed contexts (the hero) drop the Playing/00:48 chips. */
  hideStatus?: boolean;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const userPausedRef = React.useRef(false);
  const soundOnRef = React.useRef(true);
  const inViewRef = React.useRef(false);
  const detachUnlockRef = React.useRef<(() => void) | null>(null);

  const [soundOn, setSoundOn] = React.useState(true);
  const [soundBlocked, setSoundBlocked] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [needsTap, setNeedsTap] = React.useState(false);

  const detachUnlock = React.useCallback(() => {
    detachUnlockRef.current?.();
    detachUnlockRef.current = null;
  }, []);

  /** Wait for one real gesture, then give the film its soundtrack back. */
  const armUnlock = React.useCallback(() => {
    if (detachUnlockRef.current) return;
    const unlock = (event: Event) => {
      const target = event.target;
      // A click on the player's own buttons is handled by that button.
      if (target instanceof Element && target.closest("[data-promo-control]")) return;
      const video = videoRef.current;
      if (!video || !soundOnRef.current) {
        detachUnlock();
        return;
      }
      video.muted = false;
      setSoundBlocked(false);
      if (!userPausedRef.current && inViewRef.current) {
        void video.play().catch(() => {});
      }
      detachUnlock();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchstart", unlock);
    detachUnlockRef.current = () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, [detachUnlock]);

  const tryPlay = React.useCallback(() => {
    const video = videoRef.current;
    if (!video || userPausedRef.current) return Promise.resolve();
    video.muted = !soundOnRef.current;
    const attempt = video.play();
    // Older Safari returns undefined instead of a promise.
    if (!attempt) return Promise.resolve();
    return attempt.then(
      () => {
        setNeedsTap(false);
      },
      () => {
        if (!soundOnRef.current) {
          setNeedsTap(true);
          return;
        }
        // Audible autoplay refused: keep the sound-on intent, run the film
        // muted for now and restore the soundtrack on the first gesture.
        video.muted = true;
        setSoundBlocked(true);
        armUnlock();
        void video.play().catch(() => setNeedsTap(true));
      },
    );
  }, [armUnlock]);

  React.useEffect(() => () => detachUnlockRef.current?.(), []);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Reduced-motion visitors opt out of autoplay entirely and get the native
    // control bar instead; anything they start themselves plays with sound.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.controls = true;
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          inViewRef.current = entry.isIntersecting;
          if (entry.isIntersecting) void tryPlay();
          else video.pause();
        }
      },
      { threshold: 0.55 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [tryPlay]);

  const toggleSound = () => {
    const video = videoRef.current;
    // While the browser is holding the soundtrack back, the speaker button
    // means "give me sound", so it unmutes instead of flipping the toggle.
    const next = soundBlocked ? true : !soundOnRef.current;
    soundOnRef.current = next;
    setSoundOn(next);
    setSoundBlocked(false);
    detachUnlock();
    if (!video) return;
    if (next) {
      video.muted = false;
      userPausedRef.current = false;
      void tryPlay();
    } else {
      video.muted = true;
    }
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      void tryPlay();
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  };

  return (
    <div className={className ? `${styles.frame} ${className}` : styles.frame}>
      <video
        ref={videoRef}
        className={styles.video}
        src={VIDEO_SRC}
        preload="metadata"
        loop
        playsInline
        disablePictureInPicture
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-label="Zentra promotional film, 48 seconds"
      />

      {hideStatus ? null : (
        <div className={styles.topBar} aria-hidden="true">
          <span className={styles.status} data-live={playing ? "true" : "false"}>
            <span className={styles.pulse} />
            {playing ? "Playing" : "Paused"}
          </span>
          <span className={styles.duration}>00:48</span>
        </div>
      )}

      {needsTap && !playing ? (
        <button type="button" className={styles.bigPlay} onClick={togglePlay}>
          <Play size={20} strokeWidth={2.2} aria-hidden="true" />
          Play the film
        </button>
      ) : null}

      <div className={styles.controls} data-promo-control>
        {soundBlocked && playing ? (
          <span className={styles.soundHint}>Tap anywhere for sound</span>
        ) : null}
        <button
          type="button"
          className={styles.control}
          onClick={togglePlay}
          aria-label={playing ? "Pause the film" : "Play the film"}
        >
          {playing ? (
            <Pause size={15} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <Play size={15} strokeWidth={2.2} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={styles.control}
          onClick={toggleSound}
          aria-label={soundOn ? "Mute the film" : "Unmute the film"}
          aria-pressed={soundOn && !soundBlocked}
        >
          {soundOn ? (
            <Volume2 size={15} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <VolumeX size={15} strokeWidth={2.2} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
