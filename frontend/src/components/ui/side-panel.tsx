"use client"

import * as React from "react"

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

const SIDE_CLASSES = {
  right:
    "data-[side=right]:inset-y-4 data-[side=right]:right-4 data-[side=right]:h-auto data-[side=right]:max-h-[calc(100dvh-2rem)] data-[side=right]:w-[calc(100vw-2rem)]",
  left:
    "data-[side=left]:inset-y-4 data-[side=left]:left-4 data-[side=left]:h-auto data-[side=left]:max-h-[calc(100dvh-2rem)] data-[side=left]:w-[calc(100vw-2rem)]",
} as const

/**
 * Panel width presets. `md` is the default: a 28rem column that fits a form
 * without eating the board underneath — pass a larger step only when the
 * panel really carries a table.
 */
const SIDE_WIDTH_CLASSES = {
  right: {
    sm: "data-[side=right]:sm:max-w-sm",
    md: "data-[side=right]:sm:max-w-md",
    lg: "data-[side=right]:sm:max-w-lg",
    xl: "data-[side=right]:sm:max-w-xl",
    "2xl": "data-[side=right]:sm:max-w-2xl",
    "3xl": "data-[side=right]:sm:max-w-3xl",
    "4xl": "data-[side=right]:sm:max-w-4xl",
    // Half the viewport — for report/detail drawers that need a real canvas
    // but should never take the whole screen away from the board underneath.
    // The width is pinned as well as capped: the base sheet ships a
    // `w-[calc(100vw-2rem)]`, and relying on max-width alone lost to the
    // later-compiled max-width utility in some builds.
    half: "data-[side=right]:sm:w-[50vw] data-[side=right]:sm:max-w-[50vw]",
  },
  left: {
    sm: "data-[side=left]:sm:max-w-sm",
    md: "data-[side=left]:sm:max-w-md",
    lg: "data-[side=left]:sm:max-w-lg",
    xl: "data-[side=left]:sm:max-w-xl",
    "2xl": "data-[side=left]:sm:max-w-2xl",
    "3xl": "data-[side=left]:sm:max-w-3xl",
    "4xl": "data-[side=left]:sm:max-w-4xl",
    half: "data-[side=left]:sm:w-[50vw] data-[side=left]:sm:max-w-[50vw]",
  },
} as const

export type SidePanelWidth = keyof (typeof SIDE_WIDTH_CLASSES)["right"]

interface SidePanelProps {
  open: boolean
  onClose: () => void
  /** Accessible name; the visible heading stays in the panel content. */
  label: string
  width?: SidePanelWidth
  side?: "left" | "right"
  /** The panel content usually owns its own close control. */
  showCloseButton?: boolean
  className?: string
  children: React.ReactNode
}

/**
 * Floating side panel: a Radix sheet anchored to the screen edge, inset by 1rem
 * so it reads as a card over the board instead of a full-height rail. Shared by
 * every "add / detail" drawer so width and elevation stay consistent.
 */
export function SidePanel({
  open,
  onClose,
  label,
  width = "md",
  side = "right",
  showCloseButton = false,
  className,
  children,
}: SidePanelProps) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        side={side}
        showCloseButton={showCloseButton}
        // A nested overlay (message dialog, book-session board, task dock, …)
        // portals to <body>, so Radix sees its clicks — including the
        // portal-rendered date and clock popovers — as "outside" the sheet and
        // would close the drawer first (which unmounts any dialog it hosts).
        // Keep the sheet open when the click lands inside a marked nested
        // layer, its portalled popover, or the task dock; a click on the page
        // beside the drawer still dismisses it as usual.
        onPointerDownOutside={(event) => {
          const target = event.detail.originalEvent.target as Element | null;
          if (
            target?.closest?.(
              "[data-message-overlay], [data-nested-overlay], [data-keep-sheet-open], [data-radix-popper-content-wrapper]",
            )
          ) {
            event.preventDefault();
          }
        }}
        // Radix also dismisses on focus moving outside the sheet. A nested
        // overlay that portals to <body> is outside the sheet in the DOM, so
        // clicking its controls (e.g. a file picker button) focused it and
        // closed the drawer — keep the sheet open for the same nested layers.
        onFocusOutside={(event) => {
          const target = event.target as Element | null;
          if (
            target?.closest?.(
              "[data-message-overlay], [data-nested-overlay], [data-keep-sheet-open]",
            )
          ) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (
            typeof document !== "undefined" &&
            document.querySelector("[data-message-overlay], [data-nested-overlay]")
          ) {
            event.preventDefault();
          }
        }}
        className={cn(
          "gap-0 overflow-hidden rounded-xl border border-border bg-card p-0 shadow-xl",
          SIDE_CLASSES[side],
          SIDE_WIDTH_CLASSES[side][width],
          className,
        )}
      >
        <SheetTitle className="sr-only">{label}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  )
}
