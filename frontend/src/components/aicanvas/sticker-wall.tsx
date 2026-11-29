"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import styles from "./sticker-wall.module.css";

export type StickerTone =
  | "yellow"
  | "green"
  | "blue"
  | "violet"
  | "pink"
  | "orange"
  | "mint";

export type StickerShape = "pill" | "circle";

export interface StickerWallItem {
  id: string;
  /** Short reassurance line; ignored for circle stickers. */
  label?: string;
  icon: React.ReactNode;
  tone?: StickerTone;
  shape?: StickerShape;
  /** Centre of the sticker, as a percentage of the wall. */
  x: number;
  y: number;
  rotate?: number;
}

const TONES: Record<StickerTone, string> = {
  yellow: styles.yellow,
  green: styles.green,
  blue: styles.blue,
  violet: styles.violet,
  pink: styles.pink,
  orange: styles.orange,
  mint: styles.mint,
};

/**
 * Sticker wall — the AI Canvas sticker-wall surface (`@aicanvas/sticker-wall`)
 * rebuilt against this app's `motion` stack: colorful, casually rotated sticker
 * chips scattered on a wall that can be dragged around. No Matter.js physics
 * and no registry token; drag momentum is off so a sticker stays where it is
 * dropped, which suits a serious message underneath.
 *
 * Decorative and non-focusable: it is `aria-hidden`, so the status message and
 * its actions remain the only things a screen reader announces.
 */
export function StickerWall({
  items,
  className,
  ariaLabel,
}: {
  items: StickerWallItem[];
  className?: string;
  ariaLabel?: string;
}) {
  const reduce = useReducedMotion();
  const wallRef = React.useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={wallRef}
      className={cn(styles.wall, className)}
      aria-hidden
      aria-label={ariaLabel}
    >
      {items.map((item, index) => {
        const shape = item.shape ?? (item.label ? "pill" : "circle");
        return (
          <motion.div
            key={item.id}
            className={cn(
              styles.sticker,
              TONES[item.tone ?? "yellow"],
              shape === "circle" && styles.circle,
            )}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              zIndex: index + 1,
            }}
            initial={reduce ? false : { opacity: 0, scale: 0.6, rotate: 0 }}
            animate={{
              opacity: 1,
              scale: 1,
              rotate: item.rotate ?? 0,
            }}
            whileHover={reduce ? undefined : { scale: 1.06 }}
            drag
            dragConstraints={wallRef}
            dragElastic={0.1}
            dragMomentum={false}
            transition={
              reduce
                ? { duration: 0 }
                : {
                    type: "spring",
                    stiffness: 300,
                    damping: 24,
                    mass: 0.7,
                    delay: 0.05 + index * 0.035,
                  }
            }
          >
            <span className={styles.icon}>{item.icon}</span>
            {shape === "pill" && item.label ? (
              <span className={styles.label}>{item.label}</span>
            ) : null}
          </motion.div>
        );
      })}
    </div>
  );
}
