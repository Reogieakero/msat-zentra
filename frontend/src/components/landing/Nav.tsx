"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import styles from "./Nav.module.css";

const links = [
  { href: "#modules", label: "Modules" },
  { href: "#roles", label: "Roles" },
  { href: "#how", label: "Process" },
  { href: "#access", label: "Access" },
];

export function Nav() {
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    let raf = 0;
    // Deferred through a frame so the listener never writes state synchronously.
    const onScroll = () => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => setScrolled(window.scrollY > 12));
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header className={styles.nav} data-scrolled={scrolled ? "true" : "false"}>
      <div className={styles.inner}>
        <Link href="#overview" className={styles.brand} aria-label="Zentra home">
          <span className={styles.mark} aria-hidden="true">
            <img
              src="/zentra-icon-black.png"
              alt=""
              width={26}
              height={26}
              className={styles.markImg}
            />
          </span>
          <span className={styles.wordmark}>Zentra</span>
          <span className={styles.brandMeta} aria-hidden="true">
            SIS
          </span>
        </Link>

        <nav className={styles.links} aria-label="Landing sections">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={styles.link}>
              <span className={styles.linkLabel}>{link.label}</span>
            </Link>
          ))}
        </nav>

        <div className={styles.actions}>
          <span className={styles.divider} aria-hidden="true" />
          <Link href="/login" className={styles.signIn}>
            Sign in
            <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
