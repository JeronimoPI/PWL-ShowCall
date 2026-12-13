# Standalone desktop build invariants (no Emergent deps, workflow sanity). Static checks; fast, offline.
import json
import re
import subprocess
from pathlib import Path

from _paths import ROOT

R = Path(ROOT)
WF = (R / ".github/workflows/desktop-build.yml").read_text()


def test_host_requirements_have_no_emergent_packages():
    for f in ("requirements-host.txt", "requirements-dev.txt", "requirements.txt"):
        lines = [ln for ln in (R / "backend" / f).read_text().splitlines() if ln.strip() and not ln.startswith("#")]
        assert not any("emergent" in ln.lower() for ln in lines), f


def test_no_runtime_emergentintegrations_import():
    for d in ("backend", "scripts"):
        for p in (R / d).rglob("*.py"):
            if "node_modules" in p.parts or p.name == "test_standalone_build.py":
                continue
            assert not re.search(r"^\s*(from|import)\s+emergentintegrations", p.read_text(errors="ignore"), re.M), p


def test_workflow_invariants():
    assert 'python-version: "3.11"' in WF
    assert "|| true" not in WF
    assert "if-no-files-found: error" in WF
    assert "--index-url https://pypi.org/simple" in WF
    assert "scripts/ci_host_tests.py" in WF
    for h in ("--hidden-import reliability", "--hidden-import plugin_runner", "--add-data release_keys.json:."):
        assert h in WF
    for os_ in ("windows-latest", "macos-15\n", "macos-15-intel"):
        assert os_ in WF


def test_lockfiles_referenced_by_workflow_are_tracked_in_git():
    tracked = subprocess.run(["git", "ls-files"], cwd=R, capture_output=True, text=True).stdout.split()
    assert "backend/release_keys.json" in tracked, "release_keys.json not committed: --add-data breaks on CI"
    for lf in ("frontend/yarn.lock", "desktop/yarn.lock"):
        if lf not in tracked:
            assert lf not in WF, f"workflow cache keys on untracked {lf}"


def test_pinned_ci_lockfiles_match_lockfiles():
    for d in ("frontend", "desktop"):
        ci, lock = Path(ROOT) / d / "yarn.lock.pinned", Path(ROOT) / d / "yarn.lock"
        assert ci.exists(), f"{d}/yarn.lock.pinned missing: CI would resolve unpinned versions"
        if lock.exists():
            assert ci.read_bytes() == lock.read_bytes(), f"{d}/yarn.lock.pinned is stale: cp {d}/yarn.lock {d}/yarn.lock.pinned"


def test_installer_icons_referenced_by_electron_builder_exist():
    cfg = json.loads((Path(ROOT) / "desktop/package.json").read_text())["build"]
    for os_ in ("mac", "win"):
        assert (Path(ROOT) / "desktop" / cfg[os_]["icon"]).is_file(), f"missing {cfg[os_]['icon']}: electron-builder fails on {os_}"
