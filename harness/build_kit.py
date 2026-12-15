import hashlib
import json
import sys
import zipfile
from pathlib import Path

HARNESS_DIR = Path(__file__).resolve().parent
REPO_ROOT = HARNESS_DIR.parent
KIT_PACKAGE_JSON = REPO_ROOT / "packages" / "js" / "cli" / "package.json"
OUTPUT_DIR = REPO_ROOT / "web" / "public" / "downloads"
ARCHIVE_NAME = "openbooks-harness.zip"
CHECKSUM_NAME = f"{ARCHIVE_NAME}.sha256"
KIT_META_NAME = "KIT.json"
README_NAME = "README.md"
EXCLUDED_DIR_NAMES = frozenset({"__pycache__", ".pytest_cache", "bench-out"})
EXCLUDED_SUFFIXES = frozenset({".pyc"})
ENV_GLOB = ".env*"
FIXED_ZIP_TIME = (1980, 1, 1, 0, 0, 0)
FILE_MODE = 0o644


class KitBuildError(Exception):
    pass


def read_kit_version() -> str:
    try:
        package = json.loads(KIT_PACKAGE_JSON.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise KitBuildError(f"cannot read {KIT_PACKAGE_JSON}: {error}") from error
    version = package.get("version") if isinstance(package, dict) else None
    if not isinstance(version, str) or not version:
        raise KitBuildError(f"no version field in {KIT_PACKAGE_JSON}")
    return version


def find_env_files() -> list[Path]:
    return sorted(path for path in HARNESS_DIR.rglob(ENV_GLOB) if path.is_file())


def is_excluded(relative: Path) -> bool:
    return relative.suffix in EXCLUDED_SUFFIXES or any(part in EXCLUDED_DIR_NAMES for part in relative.parts[:-1])


def kit_files() -> list[Path]:
    return [
        path.relative_to(HARNESS_DIR)
        for path in HARNESS_DIR.rglob("*")
        if path.is_file() and not is_excluded(path.relative_to(HARNESS_DIR))
    ]


def build_entries(version: str) -> list[tuple[str, bytes]]:
    entries = [
        (relative.as_posix(), (HARNESS_DIR / relative).read_bytes())
        for relative in kit_files()
    ]
    names = {name for name, _ in entries}
    if README_NAME not in names:
        raise KitBuildError(f"{README_NAME} is missing from harness/")
    if KIT_META_NAME in names:
        raise KitBuildError(f"harness/ already contains {KIT_META_NAME}; it is reserved for the build")
    meta = {
        "kit_version": version,
        "package": "@lumeo_hq/openbooks",
    }
    entries.append((KIT_META_NAME, (json.dumps(meta, indent=2, sort_keys=True) + "\n").encode("utf-8")))
    return sorted(entries, key=lambda entry: entry[0])


def write_archive(archive_path: Path, entries: list[tuple[str, bytes]]) -> None:
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, data in entries:
            info = zipfile.ZipInfo(name, date_time=FIXED_ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = FILE_MODE << 16
            archive.writestr(info, data)
    with zipfile.ZipFile(archive_path) as archive:
        broken = archive.testzip()
    if broken is not None:
        raise KitBuildError(f"archive failed its CRC check at {broken}")


def main() -> int:
    try:
        env_files = find_env_files()
        if env_files:
            listed = ", ".join(path.relative_to(HARNESS_DIR).as_posix() for path in env_files)
            raise KitBuildError(f"refusing to pack, .env files found under harness/: {listed}")
        version = read_kit_version()
        entries = build_entries(version)
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        archive_path = OUTPUT_DIR / ARCHIVE_NAME
        write_archive(archive_path, entries)
        archive_bytes = archive_path.read_bytes()
    except KitBuildError as error:
        print(f"build_kit: {error}", file=sys.stderr)
        return 1
    digest = hashlib.sha256(archive_bytes).hexdigest()
    (OUTPUT_DIR / CHECKSUM_NAME).write_text(f"{digest}  {ARCHIVE_NAME}\n", encoding="utf-8")
    print(f"kit_version {version}")
    print(f"entries {len(entries)}")
    print(f"archive {archive_path}")
    print(f"bytes {len(archive_bytes)}")
    print(f"sha256 {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
