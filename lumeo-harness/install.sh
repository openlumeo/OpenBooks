#!/usr/bin/env bash
set -euo pipefail
umask 077

min_minor=11
home_dir=${LUMEO_HOME:-$HOME/.local/share/lumeo}
venv=$home_dir/venv
bin_dir=$HOME/.local/bin
launcher_path=$bin_dir/lumeo
work=''
launcher=''

cleanup() {
  if [[ -n $launcher ]]; then rm -f -- "$launcher"; fi
  if [[ -n $work ]]; then rm -rf -- "$work"; fi
}
trap cleanup EXIT

python_ok() {
  command -v "$1" >/dev/null 2>&1 || return 1
  "$1" -c "import sys; sys.exit(0 if sys.version_info >= (3, $min_minor) else 1)" >/dev/null 2>&1
}

select_python() {
  if [[ -n ${PYTHON:-} ]]; then
    if python_ok "$PYTHON"; then
      printf '%s\n' "$PYTHON"
      return 0
    fi
    echo "PYTHON must point to Python 3.$min_minor or newer" >&2
    return 1
  fi
  local candidate
  for candidate in python3 python; do
    if python_ok "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  echo "Python 3.$min_minor or newer is required" >&2
  return 1
}

py=$(select_python)

if [[ -n ${LUMEO_SOURCE_DIR:-} ]]; then
  source_pkg=$LUMEO_SOURCE_DIR/lumeo
  source_desc="local checkout $LUMEO_SOURCE_DIR"
else
  ref=${LUMEO_REF:-}
  if [[ -z $ref ]]; then
    echo "LUMEO_REF is required: set it to a release tag starting with v, or a full 40-character commit SHA" >&2
    exit 1
  fi
  if [[ $ref =~ ^[0-9a-f]{40}$ ]]; then
    ref_path=$ref
  elif [[ $ref =~ ^v[0-9][0-9A-Za-z.-]*$ && $ref != *..* ]]; then
    ref_path=refs/tags/$ref
  else
    echo "LUMEO_REF must be a release tag starting with v, or a full 40-character lowercase commit SHA" >&2
    exit 1
  fi
  if [[ -z ${LUMEO_SHA256:-} ]]; then
    echo "LUMEO_SHA256 is required: set it to the SHA-256 of the archive for LUMEO_REF" >&2
    exit 1
  fi
  if [[ ! $LUMEO_SHA256 =~ ^[0-9a-f]{64}$ ]]; then
    echo "LUMEO_SHA256 must be 64 lowercase hex characters" >&2
    exit 1
  fi
  url=https://github.com/openlumeo/OpenBooks/archive/$ref_path.tar.gz
  work=$(mktemp -d)
  archive=$work/source.tar.gz
  curl --proto '=https' --tlsv1.2 -fsSL "$url" -o "$archive"
  actual=$(sha256sum "$archive" | cut -d' ' -f1)
  if [[ $actual != "$LUMEO_SHA256" ]]; then
    echo "LUMEO_SHA256 does not match the downloaded archive for $url" >&2
    exit 1
  fi
  mkdir -p "$work/src"
  tar -xzf "$archive" -C "$work/src" --strip-components=1
  source_pkg=$work/src/lumeo-harness/lumeo
  source_desc=$url
fi

if [[ ! -f $source_pkg/pyproject.toml ]]; then
  echo "lumeo/pyproject.toml not found in the selected source" >&2
  exit 1
fi

mkdir -p "$home_dir" "$bin_dir"
rm -rf -- "$venv"
"$py" -m venv "$venv"

venv_python=$venv/bin/python
[[ -e $venv_python ]] || venv_python=$venv/Scripts/python.exe
"$venv_python" -m pip install --quiet --disable-pip-version-check "$source_pkg"

lumeo_entry=$venv/bin/lumeo
[[ -e $lumeo_entry ]] || lumeo_entry=$venv/Scripts/lumeo.exe
if [[ ! -e $lumeo_entry ]]; then
  echo "lumeo entry point was not installed" >&2
  exit 1
fi

launcher=$(mktemp "$bin_dir/.lumeo.XXXXXXXX")
printf '#!/usr/bin/env bash\nexec %q "$@"\n' "$lumeo_entry" >"$launcher"
chmod 700 "$launcher"
mv -f -- "$launcher" "$launcher_path"
launcher=''

echo "Installed $launcher_path from $source_desc"
