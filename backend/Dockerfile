# syntax=docker/dockerfile:1
#
# Zentra backend image.
#
# The SF10 PDF path shells out to LibreOffice (`services/sf10/xlsx-to-pdf.service.ts`),
# so the runtime stage installs `libreoffice-calc` plus Carlito (metric-compatible
# with Calibri) and Liberation (Arial). Arial Narrow is NOT an apt package on
# Debian bookworm (`fonts-liberation-sans-narrow` only exists from trixie on), so
# `services/sf10/assets/fonts/` ships LiberationSansNarrow TTFs and the converter
# points fontconfig at them (`fontConfigEnv` in xlsx-to-pdf.service.ts). Without
# that face LibreOffice substitutes Liberation Mono and the whole SF10 prints in
# a wide monospace face. The TTFs are also installed system-wide at the end of
# this file so anything LibreOffice runs outside the converter resolves the same
# metrics.
#
# The Prisma client is committed under `src/generated/prisma`, so the build does
# not run `prisma generate` — and CI/migrations are applied by hand, not here.

FROM node:22-bookworm-slim AS deps
# argon2 is a native addon; the build tools cover the case where no prebuilt
# binary matches the base image. They stay in this stage only.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
WORKDIR /app
COPY tsconfig.json ./
COPY src ./src
COPY build-scripts ./build-scripts
# Compile, then drop dev dependencies so the runtime copies a production tree
# (with the already-compiled native addons) instead of reinstalling.
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
# Node sizes its default old-space from the cgroup: on a 512 MB Render free
# instance that is only ~250 MB, and the API aborts with "JavaScript heap out
# of memory" under normal traffic (Express + Prisma + ExcelJS/PDF work). Give
# the heap 75% of the container and leave the rest for native/buffer/stack.
ENV NODE_ENV=production \
    HOME=/tmp \
    SF10_SOFFICE_PATH=/usr/bin/soffice \
    NODE_OPTIONS=--max-old-space-size=384

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates \
      fontconfig \
      fonts-crosextra-carlito \
      fonts-liberation2 \
      libreoffice-calc \
 && printf '%s\n' \
      '<?xml version="1.0"?>' \
      '<!DOCTYPE fontconfig SYSTEM "fonts.dtd">' \
      '<fontconfig>' \
      '  <match target="pattern">' \
      '    <test qual="any" name="family"><string>Arial Narrow</string></test>' \
      '    <edit name="family" mode="assign" binding="same"><string>Liberation Sans Narrow</string></edit>' \
      '  </match>' \
      '</fontconfig>' > /etc/fonts/conf.d/69-zentra-sf10-fonts.conf \
 && fc-cache -f \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The bundled SF10 fonts (Carlito + Liberation Sans Narrow) that ship in dist are
# also installed system-wide: the alias below and any LibreOffice path that does
# not inherit the converter's FONTCONFIG_FILE then resolve to the same metrics.
COPY --from=build /app/dist/services/sf10/assets/fonts /usr/share/fonts/truetype/zentra
RUN fc-cache -f

USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# LibreOffice writes its throwaway profile into the temp dir; `-env:UserInstallation`
# in the converter keeps concurrent runs apart, so HOME just has to be writable.
CMD ["node", "dist/index.js"]
