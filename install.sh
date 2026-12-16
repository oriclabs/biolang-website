#!/bin/sh
# BioLang installer — https://biolang.dev
# Usage: curl -fsSL https://biolang.dev/install.sh | sh
set -e

REPO="oriclabs/biolang"
INSTALL_DIR="${BIOLANG_INSTALL_DIR:-/usr/local/bin}"

# The archive's SHA-256 against checksums.sha256 of the same release.
# A different checksum always stops the install. When the check cannot run
# at all (no checksum file, no entry, no hash tool), a notice says so and the
# install goes on; BIOLANG_INSTALL_REQUIRE_VERIFY=1 stops it instead. That
# becomes the default once releases are signed (BioLang 1.10).
verify_archive() {
    if [ "${BIOLANG_INSTALL_NO_VERIFY:-}" = "1" ]; then
        say "warning: BIOLANG_INSTALL_NO_VERIFY=1, so $ARCHIVE is installed without checking its checksum."
        return 0
    fi
    SUMS_URL="https://github.com/$REPO/releases/download/${LATEST}/checksums.sha256"
    if ! curl -fsSL "$SUMS_URL" -o "$TMPDIR/checksums.sha256"; then
        unverified "could not download checksums.sha256 for ${LATEST}."
        return 0
    fi
    # Releases up to v1.1.0 recorded artifacts/<name>/<name> rather than a
    # bare filename, so match on the trailing component either way.
    EXPECTED=$(awk -v a="$ARCHIVE" '$2 ~ ("(^|/|\\*)" a "$") { print tolower($1); exit }' "$TMPDIR/checksums.sha256")
    case "$EXPECTED" in
        ????????????????????????????????????????????????????????????????) ;;
        *) unverified "checksums.sha256 of ${LATEST} has no SHA-256 for $ARCHIVE."
           return 0 ;;
    esac
    if command -v sha256sum >/dev/null 2>&1; then
        ACTUAL=$(sha256sum "$TMPDIR/$ARCHIVE" | cut -d' ' -f1)
    elif command -v shasum >/dev/null 2>&1; then
        ACTUAL=$(shasum -a 256 "$TMPDIR/$ARCHIVE" | cut -d' ' -f1)
    elif command -v openssl >/dev/null 2>&1; then
        ACTUAL=$(openssl dgst -sha256 -r "$TMPDIR/$ARCHIVE" | cut -d' ' -f1)
    else
        unverified "found no sha256sum, shasum or openssl to compute a checksum with."
        return 0
    fi
    ACTUAL=$(printf '%s' "$ACTUAL" | tr 'A-F' 'a-f')
    if [ "$EXPECTED" != "$ACTUAL" ]; then
        err "checksum mismatch for $ARCHIVE: it is not the file the release published.
  expected $EXPECTED
  actual   $ACTUAL
  Nothing was installed."
    fi
    say "Checksum verified."
}

# The check could not run: stop if asked to, otherwise say so plainly and go on.
unverified() {
    if [ "${BIOLANG_INSTALL_REQUIRE_VERIFY:-}" = "1" ]; then
        err "$1
  $ARCHIVE cannot be checked, and BIOLANG_INSTALL_REQUIRE_VERIFY=1, so nothing was installed.
  Try again, or see https://github.com/$REPO/releases/tag/${LATEST}"
    fi
    say ""
    say "NOTICE: $ARCHIVE was NOT checked: $1"
    say "  Installing anyway. To stop instead in this case, run again with"
    say "  BIOLANG_INSTALL_REQUIRE_VERIFY=1, or check the download yourself against"
    say "  https://github.com/$REPO/releases/tag/${LATEST}"
    say ""
}

main() {
    need_cmd curl
    need_cmd tar

    # Detect OS and architecture
    OS="$(uname -s)"
    ARCH="$(uname -m)"

    case "$OS" in
        Linux)  PLATFORM="linux" ;;
        Darwin) PLATFORM="macos" ;;
        *)      err "Unsupported OS: $OS. BioLang supports Linux and macOS. For Windows, download from GitHub releases." ;;
    esac

    case "$ARCH" in
        x86_64|amd64)   ARCH_NAME="x86_64" ;;
        aarch64|arm64)  ARCH_NAME="aarch64" ;;
        *)              err "Unsupported architecture: $ARCH" ;;
    esac

    ARCHIVE="biolang-${PLATFORM}-${ARCH_NAME}.tar.gz"

    # Get latest release tag
    say "Detecting latest BioLang release..."
    LATEST=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | grep '"tag_name"' | head -1 | sed 's/.*"tag_name": *"//;s/".*//')
    if [ -z "$LATEST" ]; then
        err "Could not determine latest release. Check https://github.com/$REPO/releases"
    fi
    say "Latest release: $LATEST"

    # Download
    URL="https://github.com/$REPO/releases/download/${LATEST}/${ARCHIVE}"
    TMPDIR=$(mktemp -d)
    trap 'rm -rf "$TMPDIR"' EXIT

    # A missing archive is the ordinary failure here, not a network fault: a
    # release may predate a platform being added to the build matrix. Say which
    # platform is missing rather than printing a bare URL. Linux aarch64 was in
    # exactly this state until it joined the matrix, and the hard-coded refusal
    # that used to live above stayed long after it needed to.
    say "Downloading $ARCHIVE..."
    if ! curl -fSL --progress-bar "$URL" -o "$TMPDIR/$ARCHIVE"; then
        err "No ${PLATFORM}-${ARCH_NAME} build in release ${LATEST}.
  Looked for: $URL
  Available builds are listed at https://github.com/$REPO/releases/tag/${LATEST}
  To build from source instead: cargo install --git https://github.com/$REPO bl-cli"
    fi

    # Verify against the checksums published with the release (see
    # verify_archive): a different checksum stops the install.
    verify_archive

    # Extract
    say "Extracting..."
    tar xzf "$TMPDIR/$ARCHIVE" -C "$TMPDIR"

    # Install
    if [ -w "$INSTALL_DIR" ]; then
        cp "$TMPDIR/bl" "$INSTALL_DIR/bl"
        chmod +x "$INSTALL_DIR/bl"
        for tool in bl-lsp bl-convert; do
            if [ -f "$TMPDIR/$tool" ]; then
                cp "$TMPDIR/$tool" "$INSTALL_DIR/$tool"
                chmod +x "$INSTALL_DIR/$tool"
            fi
        done
    else
        say "Installing to $INSTALL_DIR (requires sudo)..."
        sudo cp "$TMPDIR/bl" "$INSTALL_DIR/bl"
        sudo chmod +x "$INSTALL_DIR/bl"
        for tool in bl-lsp bl-convert; do
            if [ -f "$TMPDIR/$tool" ]; then
                sudo cp "$TMPDIR/$tool" "$INSTALL_DIR/$tool"
                sudo chmod +x "$INSTALL_DIR/$tool"
            fi
        done
    fi

    # The packages the release ships go in a folder of their own under
    # ~/.biolang, which bl searches after the packages you installed yourself.
    # It is replaced whole, so it always matches the bl just installed.
    if [ -d "$TMPDIR/packages" ] && [ -n "${HOME:-}" ]; then
        BUNDLED="$HOME/.biolang/bundled-packages"
        if mkdir -p "$HOME/.biolang" && rm -rf "$BUNDLED.new" \
            && cp -R "$TMPDIR/packages" "$BUNDLED.new" \
            && rm -rf "$BUNDLED" && mv "$BUNDLED.new" "$BUNDLED"; then
            PACKAGES_INSTALLED=1
        else
            say "note: the bundled packages could not be written to $BUNDLED"
        fi
    fi

    # Verify
    if command -v bl >/dev/null 2>&1; then
        say ""
        say "BioLang installed successfully!"
        say "  bl:     $(bl version 2>&1 | head -1)"
        for tool in bl-lsp bl-convert; do
            if command -v "$tool" >/dev/null 2>&1; then
                say "  $tool: installed"
            fi
        done
        if [ "${PACKAGES_INSTALLED:-0}" = "1" ]; then
            say "  packages: $BUNDLED"
        fi
        say ""
        say "Get started:"
        say "  bl repl          # interactive REPL"
        say "  bl run script.bl # run a script"
        say "  bl --help        # all commands"
        say ""
        say "Documentation: https://biolang.dev"
    else
        say ""
        say "BioLang binaries installed to $INSTALL_DIR"
        say "Make sure $INSTALL_DIR is in your PATH."
        say ""
        say "  export PATH=\"$INSTALL_DIR:\$PATH\""
        say ""
    fi
}

say() {
    printf '%s\n' "$1"
}

err() {
    say "error: $1" >&2
    exit 1
}

need_cmd() {
    if ! command -v "$1" >/dev/null 2>&1; then
        err "need '$1' (not found in PATH)"
    fi
}

main "$@"
