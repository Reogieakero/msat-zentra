"use client";

import * as React from "react";
import { Nav } from "./Nav";
import { Hero } from "./Hero";
import { Modules } from "./Modules";
import { HowItWorks } from "./HowItWorks";
import { Roles } from "./Roles";
import { Stats } from "./Stats";
import { FooterCta } from "./FooterCta";
import { Footer } from "./Footer";
import styles from "./LandingPage.module.css";

export function LandingPage() {
  const fillRef = React.useRef<HTMLSpanElement | null>(null);

  React.useEffect(() => {
    let raf = 0;
    // The rail is written straight to the DOM: a state update per scroll frame
    // would re-render every section on the page.
    const paint = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const value = Math.max(0, Math.min(1, window.scrollY / max));
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${value})`;
    };
    const onScroll = () => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(paint);
    };

    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.progress} aria-hidden="true">
        <span ref={fillRef} className={styles.progressFill} />
      </div>
      <div className={styles.content}>
        <Nav />
        <Hero />
        <Modules />
        <HowItWorks />
        <Roles />
        <Stats />
        <FooterCta />
        <Footer />
      </div>
    </main>
  );
}
