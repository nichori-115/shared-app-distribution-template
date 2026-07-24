#!/bin/sh
set -eu

launcher_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
settings="$launcher_root/settings.json"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --settings) settings=${2:?--settings requires a path}; shift 2 ;;
    *)
      echo "launch.sh: unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

settings=$(CDPATH= cd -- "$(dirname -- "$settings")" && pwd)/$(basename -- "$settings")
test -f "$settings" || {
  echo "launch.sh: settings were not found: $settings" >&2
  exit 1
}

setting() {
  /usr/bin/plutil -extract "$1" raw -o - "$settings"
}

configured_path() {
  value=$1
  case "$value" in
    *%*)
      echo "launch.sh: Windows environment variables are not supported: $value" >&2
      return 1
      ;;
    /*) printf '%s\n' "$value" ;;
    *) printf '%s/%s\n' "$(dirname -- "$settings")" "$value" ;;
  esac
}

server=$(configured_path "$(setting paths.sharedServerRoot)")
cache=$(configured_path "$(setting paths.localStoreRoot)")
app=$(setting app.name)
native_executable=$(setting app.nativeExecutable)
env_relative=$(setting paths.remoteEnvironmentFile)
mode=$(setting distributionMode)
case "$mode" in
  production|mimic) ;;
  *)
    echo "launch.sh: distributionMode must be production or mimic" >&2
    exit 1
    ;;
esac
case "$app" in
  ""|*[!A-Za-z0-9._-]*)
    echo "launch.sh: app.name contains unsafe characters" >&2
    exit 1
    ;;
esac
case "$native_executable" in
  ""|*[!A-Za-z0-9._-]*|.|..)
    echo "launch.sh: native executable name is unsafe" >&2
    exit 1
    ;;
esac
normalized_env=$(printf '%s' "$env_relative" | tr '\\' '/')
case "$normalized_env" in
  /*|..|../*|*/../*)
    echo "launch.sh: remote environment path is unsafe" >&2
    exit 1
    ;;
esac

remote_app="$server/$app"
channel_file="$remote_app/channels/stable.txt"
test -f "$channel_file" || {
  echo "launch.sh: channel was not found: $channel_file" >&2
  exit 1
}
version=$(sed -n '1p' "$channel_file")
case "$version" in
  ""|*[!0-9A-Za-z._+-]*)
    echo "launch.sh: stable release information is invalid" >&2
    exit 1
    ;;
esac

verify_release() {
  directory=$1
  test -f "$directory/manifest.sha256" || {
    echo "launch.sh: manifest was not found: $directory/manifest.sha256" >&2
    return 1
  }
  if ! awk '
    length($0) < 67 { exit 1 }
    {
      path = substr($0, 67)
      if (path ~ /^\// || path == ".." || path ~ /^\.\.\// || path ~ /\/\.\.\//) exit 1
    }
  ' "$directory/manifest.sha256"; then
    echo "launch.sh: manifest contains an unsafe path" >&2
    return 1
  fi
  expected_count=$(wc -l < "$directory/manifest.sha256" | tr -d ' ')
  actual_count=$(find "$directory" -type f \
    ! -path "$directory/manifest.json" \
    ! -path "$directory/manifest.sha256" \
    ! -name .DS_Store | wc -l | tr -d ' ')
  test "$actual_count" = "$expected_count" || {
    echo "launch.sh: release contains an unexpected or unlisted file" >&2
    return 1
  }
  (cd "$directory" && shasum -a 256 -c manifest.sha256 >/dev/null)
}

remote_release="$remote_app/releases/$version"
local_app="$cache/$app"
local_release="$local_app/versions/$version"
local_executable="$local_release/$native_executable"
temporary="$local_release.tmp.$$"
install_lock="$local_release.installing"
owns_lock=0
trap '
  rm -rf "$temporary"
  if [ "$owns_lock" -eq 1 ]; then rm -rf "$install_lock"; fi
' EXIT HUP INT TERM

verify_release "$remote_release"

local_is_valid() {
  test -x "$local_executable" &&
    verify_release "$local_release" >/dev/null 2>&1
}

if local_is_valid; then
  echo "using cached $app $version"
else
  if [ -e "$local_release" ]; then
    echo "cached $app $version is invalid; installing it again"
  fi
  mkdir -p "$local_app/versions"
  attempt=0
  while ! local_is_valid; do
    if mkdir "$install_lock" 2>/dev/null; then
      owns_lock=1
      printf '%s\n' "$$" > "$install_lock/owner"
      break
    fi
    owner=$(sed -n '1p' "$install_lock/owner" 2>/dev/null || true)
    case "$owner" in
      ""|*[!0-9]*) ;;
      *)
        if ! kill -0 "$owner" 2>/dev/null; then
          rm -rf "$install_lock"
          continue
        fi
        ;;
    esac
    attempt=$((attempt + 1))
    test "$attempt" -lt 300 || {
      echo "launch.sh: timed out waiting for another installation" >&2
      exit 1
    }
    sleep 0.2
  done
  if [ "$owns_lock" -eq 1 ] && ! local_is_valid; then
    rm -rf "$temporary" "$local_release"
    mkdir -p "$temporary"
    cp -R "$remote_release/." "$temporary/"
    verify_release "$temporary"
    mv "$temporary" "$local_release"
    echo "installed $app $version"
  fi
fi
if [ "$owns_lock" -eq 1 ]; then
  rm -rf "$install_lock"
  owns_lock=0
fi
verify_release "$local_release"

printf '%s\n' "$version" > "$local_app/current.txt"
env_file="$remote_app/$env_relative"
test -f "$env_file" || {
  echo "launch.sh: configuration was not found: $env_file" >&2
  exit 1
}

echo "starting $app $version from $local_executable"
cd "$local_release"
SHARED_APP_ENV_FILE="$env_file" \
SHARED_APP_VERSION="$version" \
SHARED_APP_NAME="$app" \
SHARED_APP_MODE="$mode" \
exec "$local_executable"
