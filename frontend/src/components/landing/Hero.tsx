import { PromoPlayer } from "./PromoPlayer";
import styles from "./Hero.module.css";

/**
 * Full-screen product film. The hero is the video: no headline column, no
 * stat strip — the landing opens on the 48-second tour and the nav sits on top
 * of it. The film owns the viewport (`100svh`), pauses itself when scrolled
 * past, and keeps its controls reachable in the bottom corner.
 */
export function Hero() {
  return (
    <section id="overview" className={styles.hero}>
      <PromoPlayer className={styles.film} hideStatus />
      <p className={styles.caption}>
        <span className={styles.captionDot} aria-hidden="true" />
        Zentra — a 48-second tour, filmed in the live system
      </p>
    </section>
  );
}
