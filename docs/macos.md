# Check the workspace on macOS

`.github/workflows/macos.yml` runs on a GitHub-hosted Apple silicon machine. It installs
Blood with the installer of the release, which verifies the SHA-256 of the archive. Then it
runs `blood check` and `blood test`, builds the demo and draws its scenes without a window.

It starts by hand only. No push and no pull request starts it:

```sh
gh workflow run macos.yml --ref my-branch                     # macos-15
gh workflow run macos.yml --ref my-branch -f image=macos-26
gh run list --workflow macos.yml --limit 1
gh run download RUN_ID --dir target/macos-run
```

Each step runs even if an earlier one failed, so one run shows every problem. The artifact
has the output of each step and the PNG files.

## What a hosted runner cannot show

Nobody sits at the machine, so a run says nothing about:

- a live window: how it opens, moves, resizes and scrolls, and how smooth it is
- real input: the keyboard, the trackpad, an input method, drag and drop, the clipboard
- a prompt of the system, such as that of the Keychain, notifications or the network
- VoiceOver and other assistive tools
- a signed and notarised app, Gatekeeper, and a start from the Finder or the Dock
- other hardware: a hosted runner is a virtual machine with a paravirtual graphics driver
