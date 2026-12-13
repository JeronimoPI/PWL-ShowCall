# PWL-ShowCall — Windows desktop start fix (final Windows build fix)

PWL Show Script Manager is an offline desktop app for show-script management, built for Windows x64, macOS Intel and macOS Apple Silicon.
This plan fixes the last failure in the Windows GitHub build, so that all three platforms produce a working installer.

## Who it's for
- PWL stage managers and technicians who install the desktop app on Windows.
- The PWL maintainer who runs the GitHub build and publishes the installers.

## Core features and experience
- **Root cause (confirmed by reading the code):**
  - The desktop app only accepts commands (app info, keychain, opening a script window) from its own built-in screens, which are files in its `ui` folder.
  - The check compares the screen's address (`file:///D:/a/.../ui/index.html`) with the folder path by plain text.
  - On Windows the folder path looks like `D:\a\...\ui`: it uses backslashes and has no leading slash. So the text never matches, and the app rejects its own screens ("untrusted sender", ERR_0x1014).
  - On macOS both use forward slashes, which is why macOS passes.
  - The Windows host tests now pass. The build reaches the startup check (smoke test) and stops there.
- **Fix:**
  - Convert the screen's address into a real file path, then check that it lies inside the app's own `ui` folder.
  - Letter case is ignored on Windows only, because Windows drive and folder names are case-insensitive.
  - The security rule stays exactly as strict:
    - Screens from outside the `ui` folder are still rejected.
    - A look-alike folder such as `ui-evil` is still rejected.
    - Paths that climb out with `..` are still rejected.
    - Web addresses are still rejected.
- **Regression tests** run on every platform. They cover:
  - Windows-style addresses accepted when inside the app folder.
  - Outside folders, look-alike folders, `..` escapes and non-file addresses rejected.
  - Unknown channels and invalid payloads still refused.
- **Windows installer:** only the regular installer (.exe), as chosen. The MSI and portable variants are dropped, which shortens the build and removes the WiX dependency.
- Checksums and upload are adjusted to the `.exe`. The build still fails loudly if no installer is produced.

## User flow
1. The fix is applied in the workspace and tested here.
2. The user clicks **Save to GitHub**.
3. The push starts the `desktop-build` workflow automatically. If no build starts: Actions → **Run workflow**.
4. The build is read through the connected GitHub account (the repository is public). The report covers:
   - the commit SHA that was built;
   - the Windows, macOS Intel and macOS Apple Silicon results;
   - the test counts;
   - the uploaded installers;
   - links to the run and to each job.
5. Success is only reported once the real Windows job on GitHub has passed.

## UI/UX feel
No visible change. The interface, data and features stay as they are. Windows users simply get an app that starts.

## Implementation phases
- **Phase 1 (MVP, built now):**
  - Path-based sender check in the desktop app.
  - Regression tests for it.
  - The Windows build produces only the regular `.exe` installer.
  - Local validation: desktop unit tests, Linux startup check, and a Windows-path simulation in the tests.
  - Docs updated: ADR-0019 and the test plan.
  - After Save to GitHub: verify the actual GitHub run on all three platforms and report.
- **Phase 2 (later, separate approval):**
  - Code signing with Apple and Windows certificates once PWL has them, which removes the Windows security warning and macOS notarisation warnings.
  - Replace the development test key with PWL's own update key.
- **Phase 3 (later, separate approval):**
  - Tagged releases with signed update files and a download page per platform.

## Assumptions
- The Windows job log provided is from the latest push, which contains the plugin-signature, i18n and WebSocket fixes. That is consistent with the host tests now passing and the build reaching the startup check.
- The FastAPI `on_event` deprecation warnings in the log are harmless and not part of this fix.
- The security rule (only the app's own screens may use desktop functions) must not be loosened. Only how the path is compared changes.
- macOS packaging settings are left as they are, so the successful macOS builds are preserved.
- Commit and push happen through **Save to GitHub**. Results are read with the GitHub account already connected, because the repository is public.
- No new features and no new phase are started.
