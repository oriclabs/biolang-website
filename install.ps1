# BioLang installer for Windows — https://biolang.dev
#
# Usage: iwr -useb https://biolang.dev/install.ps1 | iex
#
# The shell installer (install.sh) covers Linux and macOS. Windows had no
# equivalent, so the documented Windows path was a manual download, unzip and
# PATH edit while every other platform got one line.
#
# Configuration, read from the environment so it survives being piped to iex
# (a param() block does not):
#   BIOLANG_INSTALL_DIR   where to put the binaries
#                         default: %LOCALAPPDATA%\Programs\BioLang\bin
#   BIOLANG_NO_MODIFY_PATH  set to 1 to skip adding that directory to PATH
#   BIOLANG_INSTALL_REQUIRE_VERIFY  set to 1 to stop, rather than warn, when
#                         the archive cannot be checked against checksums.sha256
#   BIOLANG_INSTALL_NO_VERIFY  set to 1 to skip the check

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is far slower with the progress bar

$Repo = "oriclabs/biolang"
$InstallDir = if ($env:BIOLANG_INSTALL_DIR) { $env:BIOLANG_INSTALL_DIR }
              else { Join-Path $env:LOCALAPPDATA "Programs\BioLang\bin" }

function Say  { param($m) Write-Host $m }
# `break`, not `exit`: piped to iex, exit would close the user's PowerShell
# window before they could read why. (Fail is never called inside a loop.)
function Fail { param($m) Write-Host "error: $m" -ForegroundColor Red; break }

# ── Architecture ──
# Releases currently carry windows-x86_64 only. On arm64 Windows the x86_64
# build does run under emulation, but saying so is better than pretending the
# download is native.
$arch = $env:PROCESSOR_ARCHITECTURE
if ($arch -eq "ARM64") {
    Say "note: no native arm64 Windows build yet; installing the x86_64 build, which runs under emulation."
} elseif ($arch -ne "AMD64") {
    Fail "Unsupported architecture: $arch. BioLang ships x86_64 builds for Windows."
}
$archive = "biolang-windows-x86_64.zip"

# ── Latest release ──
Say "Detecting latest BioLang release..."
try {
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" `
                                 -Headers @{ "User-Agent" = "biolang-installer" }
} catch {
    Fail "Could not reach the GitHub API. Check https://github.com/$Repo/releases"
}
$tag = $release.tag_name
if (-not $tag) { Fail "Could not determine the latest release. Check https://github.com/$Repo/releases" }
Say "Latest release: $tag"

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("biolang-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
try {
    $zip = Join-Path $tmp $archive
    $url = "https://github.com/$Repo/releases/download/$tag/$archive"
    Say "Downloading $archive ..."
    try {
        Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing `
                          -Headers @{ "User-Agent" = "biolang-installer" }
    } catch {
        Fail "Download failed. URL: $url"
    }

    # ── Checksum ──
    # A different checksum always stops the install. When the check cannot
    # run (no checksums.sha256, no entry for the archive), a notice says so and
    # the install goes on; BIOLANG_INSTALL_REQUIRE_VERIFY=1 stops it instead.
    # That becomes the default once releases are signed (BioLang 1.10).
    # BIOLANG_INSTALL_NO_VERIFY=1 skips the check.
    if ($env:BIOLANG_INSTALL_NO_VERIFY -eq "1") {
        Say "warning: BIOLANG_INSTALL_NO_VERIFY=1, so $archive is installed without checking its checksum."
    } else {
        $sumsUrl = "https://github.com/$Repo/releases/download/$tag/checksums.sha256"
        $sums = $null
        try {
            $resp = Invoke-WebRequest -Uri $sumsUrl -UseBasicParsing `
                        -Headers @{ "User-Agent" = "biolang-installer" }
            # GitHub serves this as application/octet-stream, and Windows PowerShell
            # hands back a Byte[] rather than a string for non-text content types.
            # Splitting a Byte[] on a newline silently matches nothing, which looked
            # exactly like "the archive is not listed" when it was.
            $sums = if ($resp.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($resp.Content) }
                    else { [string]$resp.Content }
        } catch {
            $sums = $null
        }
        $unchecked = $null
        if (-not $sums) { $unchecked = "could not download checksums.sha256 for $tag." }
        # A line is "<digest>  <name>" or "<digest> *<name>"; releases up to
        # v1.1.0 named artifacts/<name>/<name>.
        $expected = $null
        foreach ($line in ([string]$sums -split "`n")) {
            $parts = $line.Trim() -split '\s+', 2
            if ($parts.Count -eq 2 -and $parts[1].TrimStart('*') -match ('(^|/)' + [regex]::Escape($archive) + '$') `
                    -and $parts[0] -match '^[0-9A-Fa-f]{64}$') {
                $expected = $parts[0].ToLower()
                break
            }
        }
        if (-not $unchecked -and -not $expected) { $unchecked = "checksums.sha256 of $tag has no SHA-256 for $archive." }
        if ($unchecked) {
            if ($env:BIOLANG_INSTALL_REQUIRE_VERIFY -eq "1") {
                Fail "$unchecked`n  $archive cannot be checked, and BIOLANG_INSTALL_REQUIRE_VERIFY=1, so nothing was installed.`n  Try again, or see https://github.com/$Repo/releases/tag/$tag"
            }
            Write-Host ""
            Write-Host "NOTICE: $archive was NOT checked: $unchecked" -ForegroundColor Yellow
            Write-Host "  Installing anyway. To stop instead in this case, run again with" -ForegroundColor Yellow
            Write-Host "  BIOLANG_INSTALL_REQUIRE_VERIFY=1, or check the download yourself against" -ForegroundColor Yellow
            Write-Host "  https://github.com/$Repo/releases/tag/$tag" -ForegroundColor Yellow
            Write-Host ""
        } else {
            $actual = (Get-FileHash -Path $zip -Algorithm SHA256).Hash.ToLower()
            if ($expected -ne $actual) {
                Fail "checksum mismatch for ${archive}: it is not the file the release published.`n  expected $expected`n  actual   $actual`n  Nothing was installed."
            }
            Say "Checksum verified."
        }
    }

    Say "Extracting..."
    Expand-Archive -Path $zip -DestinationPath $tmp -Force

    if (-not (Test-Path $InstallDir)) { New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null }
    foreach ($exe in @("bl.exe", "bl-lsp.exe", "bl-convert.exe")) {
        $src = Join-Path $tmp $exe
        if (Test-Path $src) {
            # A running bl.exe cannot be overwritten. Renaming it out of the way
            # works while the file is locked, which is how an in-place upgrade
            # succeeds when the old binary is still open somewhere.
            $dest = Join-Path $InstallDir $exe
            if (Test-Path $dest) {
                $old = "$dest.old"
                if (Test-Path $old) { Remove-Item $old -Force -ErrorAction SilentlyContinue }
                try { Rename-Item -Path $dest -NewName ($exe + ".old") -Force } catch {}
            }
            Copy-Item -Path $src -Destination $dest -Force
        }
    }

    # The packages the release ships go in a folder of their own under
    # ~\.biolang, which bl searches after the packages you installed yourself.
    # It is replaced whole, so it always matches the bl just installed.
    $Bundled = $null
    $srcPackages = Join-Path $tmp "packages"
    if ((Test-Path $srcPackages) -and $env:USERPROFILE) {
        $blHome = Join-Path $env:USERPROFILE ".biolang"
        $target = Join-Path $blHome "bundled-packages"
        $staging = "$target.new"
        try {
            if (-not (Test-Path $blHome)) { New-Item -ItemType Directory -Path $blHome -Force | Out-Null }
            if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
            Copy-Item -Path $srcPackages -Destination $staging -Recurse -Force
            if (Test-Path $target) { Remove-Item $target -Recurse -Force }
            Rename-Item -Path $staging -NewName "bundled-packages"
            $Bundled = $target
        } catch {
            Say "note: the bundled packages could not be written to $target"
        }
    }
} finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

# ── PATH ──
if ($env:BIOLANG_NO_MODIFY_PATH -ne "1") {
    $userPath = [Environment]::GetEnvironmentVariable("PATH", "User")
    $parts = @()
    if ($userPath) { $parts = $userPath -split ';' | Where-Object { $_ } }
    if ($parts -notcontains $InstallDir) {
        [Environment]::SetEnvironmentVariable("PATH", (($parts + $InstallDir) -join ';'), "User")
        Say "Added $InstallDir to your user PATH (open a new terminal to pick it up)."
    }
    # Make it usable in this session too, without waiting for a new terminal.
    if (($env:PATH -split ';') -notcontains $InstallDir) { $env:PATH = "$InstallDir;$env:PATH" }
}

$bl = Join-Path $InstallDir "bl.exe"
if (-not (Test-Path $bl)) { Fail "bl.exe was not found in $InstallDir after extraction." }

Say ""
Say "BioLang installed successfully!"
Say ("  bl:     " + (& $bl --version))
foreach ($tool in @("bl-lsp", "bl-convert")) {
    if (Test-Path (Join-Path $InstallDir "$tool.exe")) { Say "  ${tool}: installed" }
}
if ($Bundled) { Say "  packages: $Bundled" }
Say "  path:   $InstallDir"
Say ""
Say "Get started:"
Say "  bl repl          # interactive REPL"
Say "  bl run script.bl # run a script"
Say "  bl --help        # all commands"
Say ""
Say "Documentation: https://biolang.dev"
