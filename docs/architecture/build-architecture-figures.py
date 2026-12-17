"""
Builds the diagram-only Word file for docs/architecture/system-architecture-web-and-mobile.md:
  1. Unified system architecture (Web + Mobile)
  2. Web system architecture
  3. Mobile system architecture

Each figure is drawn with matplotlib (16 x 10 in canvas, A4 landscape ratio),
exported to PNG, then embedded on its own landscape page.

Run:  python docs/architecture/build-architecture-figures.py
Out:  docs/architecture/Zentra-System-Architecture-Diagrams.docx
"""
import os
import tempfile

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

W, H = 16.0, 10.0
DPI = 220

INK = "#0f172a"
BODY = "#475569"
BORDER = "#cbd5e1"
AMBER = "#d97706"
AMBER_L = "#fff7ed"
SLATE_L = "#f1f5f9"
INDIGO = "#4f46e5"
INDIGO_L = "#eef2ff"
GREEN = "#047857"
GREEN_L = "#ecfdf5"
VIOLET = "#7c3aed"
VIOLET_L = "#f5f3ff"
TIER = "#fbfcfd"

plt.rcParams["font.family"] = "DejaVu Sans"


def canvas():
    fig = plt.figure(figsize=(W, H), dpi=DPI)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, W)
    ax.set_ylim(0, H)
    ax.axis("off")
    fig.patch.set_facecolor("white")
    return fig, ax


def panel(ax, x, y, w, h, title, fc=TIER, ec=BORDER, lw=1.05, ts=8.9, tc="#94a3b8"):
    ax.add_patch(
        FancyBboxPatch(
            (x, y), w, h,
            boxstyle="round,pad=0,rounding_size=0.09",
            fc=fc, ec=ec, lw=lw, zorder=1,
        )
    )
    ax.text(x + 0.16, y + h - 0.17, title, ha="left", va="center",
            fontsize=ts, fontweight="bold", color=tc, zorder=3)


def box(ax, x, y, w, h, title=None, body=(), fc="#ffffff", ec=BORDER, lw=1.0,
        ts=10.0, bs=8.1, tc=INK, bc=BODY, rad=0.06, dash="solid", z=2):
    ax.add_patch(
        FancyBboxPatch(
            (x, y), w, h,
            boxstyle=f"round,pad=0,rounding_size={rad}",
            fc=fc, ec=ec, lw=lw, ls=dash, zorder=z,
        )
    )
    ls = 0.163
    th = (0.185 if title else 0.0) + len(body) * ls
    top = y + h / 2 + th / 2
    cx = x + w / 2
    if title:
        ax.text(cx, top - 0.0925, title, ha="center", va="center",
                fontsize=ts, fontweight="bold", color=tc, zorder=z + 1)
    for i, line in enumerate(body):
        ax.text(cx, top - (0.185 if title else 0) - 0.0815 - i * ls, line,
                ha="center", va="center", fontsize=bs, color=bc, zorder=z + 1)


def arrow(ax, p1, p2, color=BODY, lw=1.25, ls="solid", ms=11, z=5):
    ax.add_patch(
        FancyArrowPatch(p1, p2, arrowstyle="-|>", mutation_scale=ms, color=color,
                        lw=lw, ls=ls, shrinkA=0.5, shrinkB=0.5, zorder=z,
                        joinstyle="round", capstyle="round")
    )


def elbow(ax, pts, color=BODY, lw=1.25, ls="solid", ms=11, z=5):
    for a, b in zip(pts[:-2], pts[1:-1]):
        ax.plot([a[0], b[0]], [a[1], b[1]], color=color, lw=lw, ls=ls,
                zorder=z, solid_capstyle="round")
    ax.add_patch(
        FancyArrowPatch(pts[-2], pts[-1], arrowstyle="-|>", mutation_scale=ms,
                        color=color, lw=lw, ls=ls, shrinkA=0, shrinkB=0.5, zorder=z)
    )


def side_label(ax, y, text):
    ax.text(0.23, y, text, rotation=90, ha="center", va="center",
            fontsize=6.9, fontweight="bold", color="#b6c2d1")


# --------------------------------------------------------------------------
# Figure 1 — Unified architecture (web + mobile)
# --------------------------------------------------------------------------
def figure_unified(path):
    fig, ax = canvas()
    ax.text(W / 2, 9.72, "UNIFIED SYSTEM ARCHITECTURE  ·  WEB + MOBILE OVER ONE SHARED BACKEND",
            ha="center", va="center", fontsize=11.5, fontweight="bold", color=INK)

    side_label(ax, 9.15, "USERS")
    box(ax, 0.55, 8.82, 7.3, 0.82, "Web desk users",
        ["Admin · Principal · Registrar / Record Keeper",
         "Guidance · Nurse · ADM Coordinator · Teacher / Adviser"],
        fc=SLATE_L, ec="#94a3b8")
    box(ax, 8.15, 8.82, 7.45, 0.82, "Mobile users",
        ["Adviser · Subject Teacher · ADM Coordinator",
         "Student · Parent"],
        fc=SLATE_L, ec="#94a3b8")

    side_label(ax, 7.75, "CLIENT")
    box(ax, 0.55, 7.0, 7.3, 1.5, "WEB CLIENT — Browser",
        ["Next.js 16 · React 19 · TypeScript",
         "TanStack Query · role shells",
         "Supabase Realtime client"],
        fc=AMBER_L, ec=AMBER, ts=10.2)
    box(ax, 8.15, 7.0, 7.45, 1.5, "MOBILE CLIENT — Flutter (Android / iOS)",
        ["Riverpod · go_router · Dio API client",
         "Hive query cache + offline outbox",
         "FCM push + local notifications"],
        fc=INDIGO_L, ec=INDIGO, ts=10.2)

    arrow(ax, (3.4, 8.82), (3.4, 8.5))
    arrow(ax, (11.6, 8.82), (11.6, 8.5))

    side_label(ax, 6.45, "TRANSPORT")
    box(ax, 5.3, 6.15, 5.4, 0.6, "INTERNET — HTTPS / TLS · REST / JSON",
        ["Bearer JWT + refresh cookie + x-school-year-id / x-term-id"],
        fc="#ffffff", ec="#94a3b8", ts=9.2, bs=7.5)
    arrow(ax, (5.9, 7.0), (6.55, 6.75))
    arrow(ax, (10.0, 7.0), (9.45, 6.75))
    arrow(ax, (8.0, 6.15), (8.0, 5.8))

    side_label(ax, 4.75, "APPLICATION")
    panel(ax, 0.55, 3.7, 15.05, 2.1,
          "APPLICATION LAYER — SHARED EXPRESS 4 REST API (TYPESCRIPT)")
    box(ax, 0.8, 4.25, 4.9, 1.15, "API gateway & middleware",
        ["helmet · CORS · rate-limit",
         "requireAuth (JWT) · requireRole",
         "gradeBandGuard · termScope", "Zod validation"])
    box(ax, 5.95, 4.25, 6.5, 1.15, "Domain services",
        ["Auth & accounts · Academic (grading, attendance,",
         "timetable, honor roll) · Welfare (anecdotal, referrals,",
         "interventions, ADM, risk) · Records (SF10, registry,",
         "reports, audit) · shared kernel"])
    box(ax, 12.7, 4.25, 2.65, 1.15, "Notification fan-out",
        ["fanoutNotification()", "→ Notification row", "+ sendPushToUser()"], ts=9.4)
    arrow(ax, (5.7, 4.82), (5.95, 4.82))
    arrow(ax, (12.45, 4.82), (12.7, 4.82))
    box(ax, 0.8, 3.8, 14.55, 0.36,
        "Background sweeps (hourly) — auto-absent · risk snapshots · grade-flag escalation",
        fc="#ffffff", ec=BORDER, ts=8.6)

    side_label(ax, 1.8, "DATA & EXTERNAL")
    panel(ax, 0.55, 0.3, 15.05, 3.0, "DATA LAYER & CLOUD SERVICES")
    box(ax, 0.8, 1.85, 5.3, 0.95, "PostgreSQL (Supabase)",
        ["Prisma ORM · 56 models", "RLS policies · versioned migrations"],
        fc=GREEN_L, ec=GREEN)
    box(ax, 6.35, 1.85, 4.2, 0.95, "Upstash Redis",
        ["optional GET cache", "tag invalidation · fail-open"],
        fc=GREEN_L, ec=GREEN)
    box(ax, 10.8, 1.85, 4.55, 0.95, "Supabase Storage",
        ["documents · images", "SF10 files · attachments"],
        fc=GREEN_L, ec=GREEN)

    r2w = (14.55 - 3 * 0.2) / 4
    r2x = [0.8 + i * (r2w + 0.2) for i in range(4)]
    box(ax, r2x[0], 0.45, r2w, 0.95, "Supabase Realtime",
        ["postgres_changes (RLS)", "→ live web subscriptions"], fc=VIOLET_L, ec=VIOLET)
    box(ax, r2x[1], 0.45, r2w, 0.95, "Supabase Auth + Email",
        ["Google OAuth (PKCE)", "verification · reset codes"], fc=VIOLET_L, ec=VIOLET)
    box(ax, r2x[2], 0.45, r2w, 0.95, "Firebase Cloud Messaging",
        ["multicast push", "→ DeviceToken rows"], fc=VIOLET_L, ec=VIOLET)
    box(ax, r2x[3], 0.45, r2w, 0.95, "LibreOffice headless",
        ["SF10 XLSX → PDF", "(drawn fallback)"], fc=VIOLET_L, ec=VIOLET)

    for x in (2.4, 6.6, 10.4, 13.6):
        arrow(ax, (x, 3.7), (x, 3.33), ls="dashed")

    elbow(ax, [(0.8, 0.925), (0.38, 0.925), (0.38, 7.75), (0.55, 7.75)],
          color=VIOLET, ls="dashed")
    elbow(ax, [(r2x[2] + r2w / 2, 1.4), (r2x[2] + r2w / 2, 1.62), (15.76, 1.62),
               (15.76, 7.75), (15.6, 7.75)],
          color=VIOLET, ls="dashed")

    fig.savefig(path, facecolor="white")
    plt.close(fig)


# --------------------------------------------------------------------------
# Figure 2 — Web system architecture
# --------------------------------------------------------------------------
def figure_web(path):
    fig, ax = canvas()
    ax.text(W / 2, 9.72, "WEB SYSTEM ARCHITECTURE  ·  THREE-TIER CLIENT–SERVER (ZENTRA WEB)",
            ha="center", va="center", fontsize=11.5, fontweight="bold", color=INK)

    box(ax, 0.55, 9.0, 15.05, 0.55,
        "DESK USERS — Admin · Principal · Registrar / Record Keeper · Guidance · "
        "Nurse · ADM Coordinator · Teacher / Adviser",
        fc=SLATE_L, ec="#94a3b8", ts=9.0)

    side_label(ax, 7.6, "PRESENTATION")
    panel(ax, 0.55, 6.45, 8.0, 2.35,
          "PRESENTATION TIER — BROWSER (NEXT.JS 16 · REACT 19)")
    box(ax, 0.8, 7.55, 7.5, 0.72,
        "Role shells (app/<role>) — routing · forms · dashboards · print record sheets",
        fc=AMBER_L, ec=AMBER, ts=9.0)
    bw = (7.5 - 2 * 0.2) / 3
    for i, (t, b) in enumerate([
        ("TanStack Query cache", ["useLiveQuery · 20 s poll", "keepPreviousData"]),
        ("Axios client", ["JWT + term headers", "401 single-flight refresh"]),
        ("Realtime channels", ["postgres_changes", "→ cache invalidation"]),
    ]):
        box(ax, 0.8 + i * (bw + 0.2), 6.68, bw, 0.72, t, b, fc=AMBER_L, ec=AMBER, ts=9.0, bs=7.6)

    panel(ax, 8.8, 6.45, 6.8, 2.35, "SECURITY & CROSS-CUTTING CONTROLS")
    for i, line in enumerate([
        "argon2id password hashing · JWT access + httpOnly refresh cookie",
        "RBAC — requireAuth · requireRole · requireOwnershipOrRole · gradeBandGuard",
        "PostgreSQL RLS · Zod validation · Prisma parameterized queries",
        "AES-256-GCM on contact data · audit log (old/new JSON) · HTTPS/TLS",
        "Redis cache · 15-per-page pagination · memoized term scope · ETag",
    ]):
        ax.text(9.0, 8.13 - i * 0.32, "•  " + line, ha="left", va="center",
                fontsize=8.0, color=BODY, zorder=3)

    arrow(ax, (4.5, 9.0), (4.5, 8.8))

    side_label(ax, 5.85, "TRANSPORT")
    box(ax, 0.55, 5.85, 15.05, 0.5,
        "INTERNET — HTTPS / TLS · REST / JSON   ·   Bearer JWT + httpOnly refresh cookie"
        " + x-school-year-id / x-term-id",
        fc="#ffffff", ec="#94a3b8", ts=8.9)
    arrow(ax, (4.5, 6.45), (4.5, 6.35))

    side_label(ax, 4.1, "APPLICATION")
    panel(ax, 0.55, 2.6, 15.05, 3.0,
          "APPLICATION TIER — EXPRESS 4 REST API (TYPESCRIPT) · /api/*")
    box(ax, 0.8, 4.72, 14.55, 0.68,
        "Router + middleware — helmet · CORS · rate-limit · requireAuth (JWT) · "
        "requireRole · gradeBandGuard · termScope · Zod validate",
        fc="#ffffff", ec=BORDER, ts=8.8)
    arrow(ax, (4.5, 5.85), (4.5, 5.6))

    sw = (14.55 - 3 * 0.25) / 4
    svc = [
        ("Auth & accounts", ["argon2id · JWT issue/refresh",
                             "Google OAuth · /api/mobile/auth",
                             "registration approval · reset"]),
        ("Academic", ["grade components · assessments",
                      "DepEd transmutation · finals lock",
                      "attendance · timetable · honor roll"]),
        ("Welfare", ["anecdotal · referrals · sessions",
                     "interventions · ADM stages",
                     "live risk engine"]),
        ("Records & system", ["SF10 · registry desks · reports",
                              "notifications · audit",
                              "admin aggregates"]),
    ]
    for i, (t, b) in enumerate(svc):
        box(ax, 0.8 + i * (sw + 0.25), 3.42, sw, 1.08, t, b, ts=9.4)

    for x in (2.6, 6.4, 10.2, 13.6):
        arrow(ax, (x, 4.72), (x, 4.5))

    box(ax, 0.8, 2.75, 14.55, 0.5,
        "Shared kernel — writeAudit · fanoutNotification (+ push) · Redis cache + tag "
        "invalidation · pagination · mailer",
        fc="#ffffff", ec=BORDER, ts=8.6)
    for x in (2.6, 6.4, 10.2, 13.6):
        arrow(ax, (x, 3.42), (x, 3.25))

    side_label(ax, 1.3, "DATA")
    panel(ax, 0.55, 0.3, 15.05, 2.0, "DATA TIER & MANAGED SERVICES")
    widths = [3.1, 2.05, 2.25, 1.95, 2.3, 1.9]
    data = [
        ("PostgreSQL (Supabase)", ["Prisma ORM", "56 models · RLS · migrations"], GREEN_L, GREEN),
        ("Upstash Redis", ["GET cache + tags", "15 s / 30 s / 1 h"], GREEN_L, GREEN),
        ("Supabase Storage", ["documents · SF10", "attachments"], GREEN_L, GREEN),
        ("Supabase Realtime", ["postgres_changes", "RLS-scoped"], VIOLET_L, VIOLET),
        ("Supabase Auth + Email", ["Google OAuth", "OTP verification / reset"], VIOLET_L, VIOLET),
        ("LibreOffice headless", ["SF10 XLSX → PDF", "print layout"], VIOLET_L, VIOLET),
    ]
    x = 0.8
    rt_x = None
    for (t, b, fc, ec), w in zip(data, widths):
        box(ax, x, 0.55, w, 1.15, t, b, fc=fc, ec=ec, ts=8.8, bs=7.6)
        if t == "Supabase Realtime":
            rt_x = x + w / 2
        x += w + 0.2

    for x in (2.4, 7.5, 12.5):
        arrow(ax, (x, 2.6), (x, 2.25), ls="dashed")

    elbow(ax, [(rt_x, 0.55), (rt_x, 0.16), (0.34, 0.16), (0.34, 7.2), (0.55, 7.2)],
          color=VIOLET, ls="dashed")

    fig.savefig(path, facecolor="white")
    plt.close(fig)


# --------------------------------------------------------------------------
# Figure 3 — Mobile system architecture
# --------------------------------------------------------------------------
def figure_mobile(path):
    fig, ax = canvas()
    ax.text(W / 2, 9.72, "MOBILE SYSTEM ARCHITECTURE  ·  FLUTTER CLIENT + OFFLINE-FIRST SYNC",
            ha="center", va="center", fontsize=11.5, fontweight="bold", color=INK)

    box(ax, 0.55, 9.0, 15.05, 0.55,
        "MOBILE USERS — Adviser · Subject Teacher · ADM Coordinator · Student · Parent",
        fc=SLATE_L, ec="#94a3b8", ts=9.2)
    arrow(ax, (4.0, 9.0), (4.0, 8.8))

    side_label(ax, 6.1, "CLIENT")
    panel(ax, 0.55, 3.45, 8.1, 5.35,
          "FLUTTER APP (ANDROID / IOS) — RIVERPOD · GO_ROUTER")

    box(ax, 0.8, 7.75, 7.6, 0.72, "Feature screens (lib/features/*)",
        ["adviser · teacher · coordinator · student · parent · Bama chat · "
         "referrals · anecdotal · settings"],
        fc=INDIGO_L, ec=INDIGO, ts=9.4, bs=7.6)
    box(ax, 0.8, 7.05, 7.6, 0.5,
        "Riverpod providers + go_router (deep links · push-tap routing)",
        fc=INDIGO_L, ec=INDIGO, ts=8.8)
    box(ax, 0.8, 6.35, 7.6, 0.5,
        "Repositories / *_data.dart — fetch · map · cache · translate actions to outbox",
        fc=INDIGO_L, ec=INDIGO, ts=8.6)
    box(ax, 0.8, 5.5, 7.6, 0.65, "Dio API client",
        ["Bearer JWT · x-school-year-id / x-term-id · refresh-cookie replay · single-flight 401"],
        fc=INDIGO_L, ec=INDIGO, ts=9.4, bs=7.6)

    for y1, y2 in [(7.75, 7.55), (7.05, 6.85), (6.35, 6.15)]:
        arrow(ax, (4.6, y1), (4.6, y2))
    arrow(ax, (4.6, 5.5), (4.6, 5.42))

    hw = (7.6 - 2 * 0.2) / 3
    hx = [0.8 + i * (hw + 0.2) for i in range(3)]
    box(ax, hx[0], 4.2, hw, 1.0, "Hive — query cache",
        ["GET responses keyed by", "user + role + term"], fc=INDIGO_L, ec=INDIGO, ts=9.0, bs=7.6)
    box(ax, hx[1], 4.2, hw, 1.0, "Hive — document cache",
        ["PDFs · signatures", "offline viewing"], fc=INDIGO_L, ec=INDIGO, ts=9.0, bs=7.6)
    box(ax, hx[2], 4.2, hw, 1.0, "Hive outbox + auto_sync",
        ["pending writes tagged opId", "FIFO flush on reconnect"], fc=INDIGO_L, ec=INDIGO, ts=9.0, bs=7.6)

    arrow(ax, (7.0, 5.5), (7.0, 5.2), color=INDIGO)
    arrow(ax, (8.38, 5.2), (8.38, 5.5), color=INDIGO, ls="dashed")

    box(ax, 0.8, 3.6, 3.75, 0.42,
        "flutter_secure_storage — access token + refresh cookie", fc=INDIGO_L, ec=INDIGO, ts=8.0)
    box(ax, 4.65, 3.6, 3.75, 0.42,
        "Push service — FCM token · local notifications", fc=INDIGO_L, ec=INDIGO, ts=8.0)

    panel(ax, 8.85, 6.5, 6.75, 2.3, "OFFLINE-FIRST SYNC LOOP")
    steps = [
        "1   connectivity_plus reports no connection",
        "2   write queued in Hive outbox with an opId",
        "3   reconnect → auto_sync flushes FIFO",
        "4   same account / term guards on every op",
        "5   server dedupes by opId, last-write-wins",
    ]
    for i, s in enumerate(steps):
        ax.text(9.05, 8.05 - i * 0.34, s, ha="left", va="center",
                fontsize=8.0, color=BODY, zorder=3)

    panel(ax, 8.85, 4.55, 6.75, 1.75, "PUSH CHANNEL")
    for i, s in enumerate([
        "backend write → fanoutNotification()",
        "→ sendPushToUser() → FCM multicast",
        "firebase_messaging → foreground notification",
        "or go_router destination on tap",
    ]):
        ax.text(9.05, 5.9 - i * 0.32, s, ha="left", va="center",
                fontsize=8.0, color=BODY, zorder=3)
    panel(ax, 8.85, 3.45, 6.75, 0.9, "GOOGLE SIGN-IN — SUPABASE PKCE")
    ax.text(9.05, 3.78,
            "system browser → msat-zentra://login-callback → /api/mobile/auth/google/exchange",
            ha="left", va="center", fontsize=7.5, color=BODY, zorder=3)
    ax.text(9.05, 3.6, "verified Supabase token exchanged for a Zentra session",
            ha="left", va="center", fontsize=7.5, color=BODY, zorder=3)

    side_label(ax, 2.85, "TRANSPORT")
    box(ax, 0.55, 2.75, 15.05, 0.42,
        "INTERNET — HTTPS / TLS · REST / JSON   ·   Bearer JWT + replayed refresh cookie "
        "+ x-school-year-id / x-term-id",
        fc="#ffffff", ec="#94a3b8", ts=8.9)
    arrow(ax, (4.5, 3.45), (4.5, 3.2))

    side_label(ax, 1.45, "SERVER & DATA")
    panel(ax, 0.55, 0.3, 8.1, 2.3, "SHARED EXPRESS 4 API — SAME BACKEND AS WEB")
    box(ax, 0.8, 0.8, 7.6, 1.3, None,
        ["/api/* · /api/mobile/auth/* · /api/notifications/device-token",
         "middleware · RBAC · Zod · term scope",
         "services · Prisma ORM · audit · cache",
         "identical contract and RBAC as the web client"], fc="#ffffff", ec=BORDER, bs=8.1)
    arrow(ax, (4.5, 2.75), (4.5, 2.6))

    panel(ax, 8.85, 0.3, 6.75, 2.3, "DATA TIER")
    box(ax, 9.1, 0.8, 6.25, 1.3, "PostgreSQL (Supabase)",
        ["same 56-model schema · RLS policies",
         "no direct database access from the app",
         "one source of truth for web and mobile"], fc=GREEN_L, ec=GREEN, ts=9.4, bs=8.0)
    arrow(ax, (8.65, 1.55), (8.85, 1.55))

    fig.savefig(path, facecolor="white")
    plt.close(fig)


# --------------------------------------------------------------------------
# Assemble the Word file
# --------------------------------------------------------------------------
def build_docx(figures, out):
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Cm, Pt, RGBColor

    doc = Document()
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.LANDSCAPE
    sec.page_width, sec.page_height = Cm(29.7), Cm(21.0)  # A4 landscape
    sec.left_margin = sec.right_margin = Cm(1.1)
    sec.top_margin = Cm(0.9)
    sec.bottom_margin = Cm(0.9)

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)

    captions = [
        "Figure 1. Unified System Architecture — Zentra Web + Zentra Mobile",
        "Figure 2. Web System Architecture — Three-Tier Client–Server",
        "Figure 3. Mobile System Architecture — Flutter Client with Offline-First Sync",
    ]

    for i, (png, caption) in enumerate(zip(figures, captions)):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(6)
        run = p.add_run(caption)
        run.bold = True
        run.font.size = Pt(12)
        run.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)

        pic = doc.add_paragraph()
        pic.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pic.add_run().add_picture(png, width=Cm(27.5))

        if i < len(figures) - 1:
            doc.add_page_break()

    doc.save(out)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, "Zentra-System-Architecture-Diagrams.docx")
    tmp = tempfile.mkdtemp(prefix="zentra-arch-")
    figs = []
    for name, fn in (
        ("fig1-unified.png", figure_unified),
        ("fig2-web.png", figure_web),
        ("fig3-mobile.png", figure_mobile),
    ):
        p = os.path.join(tmp, name)
        fn(p)
        figs.append(p)
    build_docx(figs, out)
    print("wrote", out)
    for p in figs:
        print("figure", p)


if __name__ == "__main__":
    main()
