ARG NODE_VERSION=22-alpine@sha256:16e22a550f3863206a3f701448c45f7912c6896a62de43add43bb9c86130c3e2
ARG PORT=80

FROM node:$NODE_VERSION AS proxybuild

ARG PORT

USER node
WORKDIR /app
COPY proxy /app

ENV NODE_ENV=development
ENV PORT=$PORT

# Currently nothing to build inside
# RUN npm run install
# RUN npm run build
# RUN rm /app/node_modules

###
# Build is done on github so no need for docker build
#FROM node:$NODE_VERSION as frontendBuild
#
#USER node
#WORKDIR /app
#COPY . /app
#
#ENV NODE_ENV=development
#ENV PORT=$PORT
#
#RUN npm install --ignore-scripts
#RUN npm run build

# Prod build
FROM node:$NODE_VERSION

ARG PORT=80

# CVE-2026-14456: OpenSSL DoS via unbounded memory growth in the QUIC server.
# Alpine 3.24 ships the fix in 3.5.8-r0, but the pinned node:22-alpine still
# carries 3.5.7-r0 and upstream has not rebuilt, so bumping the base digest
# does not help. Take the patched packages straight from the Alpine repo.
#
# CVE-2026-85091: zlib heap buffer overflow in gz_vacate(). Same situation:
# the pinned base carries 1.3.2-r0, Alpine 3.24 ships the fix in 1.3.2-r1.
# CVE-2026-107891: Alpine 3.24 fixes musl and musl-utils in 1.2.6-r3.
#
# CVE-2026-124709: OpenSSL DoS via a memory leak in QUIC stream handling,
# fixed in 3.5.9-r2. A bare `apk upgrade` line never changes, so the GitHub
# Actions layer cache kept serving the old 3.5.9-r0 layer. Alpine's stable
# v3.24 x86_64 index did not yet publish that revision when this image failed,
# so install only these ABI-compatible libraries from edge/main at or above
# the patched version; keep the other upgrades on stable.
#
# CVE-2026-107494: OpenSSL DoS via unbounded QUIC frames, fixed in 3.5.10-r0.
# The raised minimum also changes the layer key, so a cached layer with an
# older OpenSSL cannot be reused.
RUN apk upgrade --no-cache zlib musl musl-utils \
	&& apk add --no-cache --upgrade \
		--repository https://dl-cdn.alpinelinux.org/alpine/edge/main \
		'libssl3>=3.5.10-r0' \
		'libcrypto3>=3.5.10-r0'

# The node base image bundles an npm whose vendored dependencies (tar,
# sigstore, picomatch, brace-expansion, undici) carry fixable HIGH/CRITICAL
# CVEs flagged by the Trivy publish gate. Upgrade npm to a release that ships
# fixed versions, then patch the ones no npm release bundles yet: at
# npm@12.1.0 the newest available, brace-expansion is still 5.0.9 and undici
# still 6.28.0, so bumping npm alone cannot clear the gate.
#   brace-expansion 5.0.11 - CVE-2026-102276, CVE-2026-102278
#   ip-address     10.3.1  - CVE-2026-69192
#   undici          6.29.1 - CVE-2026-19534, CVE-2026-109869
RUN npm install -g npm@11.18.0 \
	&& cd /tmp \
	&& npm pack brace-expansion@5.0.11 \
	&& mkdir -p /tmp/brace-expansion-patch \
	&& tar -xzf brace-expansion-5.0.11.tgz -C /tmp/brace-expansion-patch \
	&& rm -rf /usr/local/lib/node_modules/npm/node_modules/brace-expansion \
	&& mv /tmp/brace-expansion-patch/package /usr/local/lib/node_modules/npm/node_modules/brace-expansion \
	&& rm -rf /tmp/brace-expansion-patch /tmp/brace-expansion-5.0.11.tgz \
	&& npm pack ip-address@10.3.1 \
	&& mkdir -p /tmp/ip-address-patch \
	&& tar -xzf ip-address-10.3.1.tgz -C /tmp/ip-address-patch \
	&& rm -rf /usr/local/lib/node_modules/npm/node_modules/ip-address \
	&& mv /tmp/ip-address-patch/package /usr/local/lib/node_modules/npm/node_modules/ip-address \
	&& rm -rf /tmp/ip-address-patch /tmp/ip-address-10.3.1.tgz \
	# CVE-2026-73566: node-tar DoS via a crafted long path. npm@11.18.0 still
	# bundles tar 7.5.19; patch it up to the fixed 7.5.21 the same way.
	&& npm pack tar@7.5.21 \
	&& mkdir -p /tmp/tar-patch \
	&& tar -xzf tar-7.5.21.tgz -C /tmp/tar-patch \
	&& rm -rf /usr/local/lib/node_modules/npm/node_modules/tar \
	&& mv /tmp/tar-patch/package /usr/local/lib/node_modules/npm/node_modules/tar \
	&& rm -rf /tmp/tar-patch /tmp/tar-7.5.21.tgz \
	# CVE-2026-19534: undici DoS via an unrequested WebSocket subprotocol.
	# npm vendors 6.28.0 up to and including npm@12.1.0; 6.28.1 is the fix.
	# CVE-2026-109869: undici DoS via an unhandled stream error; fixed in 6.29.1.
	&& npm pack undici@6.29.1 \
	&& mkdir -p /tmp/undici-patch \
	&& tar -xzf undici-6.29.1.tgz -C /tmp/undici-patch \
	&& rm -rf /usr/local/lib/node_modules/npm/node_modules/undici \
	&& mv /tmp/undici-patch/package /usr/local/lib/node_modules/npm/node_modules/undici \
	&& rm -rf /tmp/undici-patch /tmp/undici-6.29.1.tgz \
	# CVE-2026-140234 to -140240: node-tar PAX/ustar header parsing, fixed only
	# in tar 8 (8.0.0/8.0.2). No npm release bundles tar 8 yet (npm@12.2.3 still
	# pins ^7.5.22), and npm 11 cannot unpack packages with it. Stage 8.0.5 here
	# and swap it in after `npm ci` below; `npm run start` never unpacks anything.
	&& npm pack tar@8.0.5 \
	&& mkdir -p /opt/npm-tar-8 \
	&& tar -xzf tar-8.0.5.tgz -C /opt/npm-tar-8 \
	&& rm -f /tmp/tar-8.0.5.tgz \
	&& npm cache clean --force

# CVE-2026-140044: BusyBox information disclosure via the HTTP daemon document
# root (busybox, busybox-binsh, ssl_client), fixed in 1.37.0-r32. The base
# image carries r31; the minimum versions take the fix from Alpine 3.24 and
# fail the build if the repo lacks it.
#
# CVE-2026-38754: BusyBox DoS via a heap overflow in ifsbreakup(), same
# packages, fixed in 1.37.0-r33. The raised minimum also changes the layer key,
# so a cached layer with r32 cannot be reused.
#
# Alpine 3.24 has not yet published r33 for aarch64: on 19 Dec 2026 its
# aarch64 index still ends at r32, while x86_64 ships r35. A floor of r33
# therefore made every linux/arm64 build fail ("unable to select packages").
# arm64 keeps the r32 floor (CVE-2026-140044 fixed) and `--upgrade` takes any
# newer build as soon as Alpine publishes it; raise it to r33 then. Every other
# platform keeps r33, so CVE-2026-38754 stays fixed where the fix exists.
ARG TARGETARCH
RUN case "$TARGETARCH" in \
		arm64) busybox_min=1.37.0-r32 ;; \
		*) busybox_min=1.37.0-r33 ;; \
	esac \
	&& apk add --no-cache --upgrade "busybox>=$busybox_min" \
		"busybox-binsh>=$busybox_min" "ssl_client>=$busybox_min"

USER node
WORKDIR /app
EXPOSE $PORT
COPY --from=proxybuild /app ./
COPY --chown=node:node build /app/build
COPY --chown=node:node scripts/docker-entrypoint.sh /app/docker-entrypoint.sh

ENV NODE_ENV=production
ENV PORT=$PORT

RUN npm ci --ignore-scripts

# Swap npm's tar for the staged 8.0.5 now that npm ci is done (see above), and
# check npm still starts and the new tar loads as CommonJS.
USER root
RUN rm -rf /usr/local/lib/node_modules/npm/node_modules/tar \
	&& mv /opt/npm-tar-8/package /usr/local/lib/node_modules/npm/node_modules/tar \
	&& rm -rf /opt/npm-tar-8 \
	&& npm --version \
	&& node -e "require('/usr/local/lib/node_modules/npm/node_modules/tar')"
USER node

ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["npm", "run", "start"]
