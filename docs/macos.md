# Check the workspace on macOS

`.github/workflows/macos.yml` runs on a GitHub-hosted Apple silicon machine. It installs
Blood with the installer of the release, which verifies the SHA-256 of the archive. Then it
runs `blood check` and `blood test`, tries TLS against a local server, builds the demo and draws
its scenes without a window.

It starts by hand only. No push and no pull request starts it:

```sh
gh workflow run macos.yml --ref my-branch                     # macos-15
gh workflow run macos.yml --ref my-branch -f image=macos-26
gh run list --workflow macos.yml --limit 1
gh run download RUN_ID --dir target/macos-run
```

Each step runs even if an earlier one failed, so one run shows every problem. The artifact
has the output of each step and the PNG files.

## Result on 25 December 2026

Apple M1 (virtual, 3 cores, 7 GB), Blood 0.0.23:

| | macOS 15.8.3, Xcode 16.4 | macOS 26.7.3, Xcode 26.6 |
| --- | --- | --- |
| Run | [51826516974](https://github.com/aiconsultancy/subspace-bloodwork/actions/runs/51826516974) | [51826520036](https://github.com/aiconsultancy/subspace-bloodwork/actions/runs/51826520036) |
| `blood check` | passed, 36 s | passed, 36 s |
| `blood test` | 1474 passed, 0 failed, 0 skipped, 257 s | 1474 passed, 0 failed, 0 skipped, 376 s |
| TLS cases | 21 of 21 | 21 of 21 |
| Build of the demo | 46 s | 48 s |
| 18 scenes, drawn two times | the same bytes, 34 s | the same bytes, 32 s |

**20 of the 1474 tests did nothing here.** They need a Linux keyring, and pass without one. The log has
`not run` for each. So 1454 tests tested something. On Linux, CI makes those 20 fail if they cannot run.

![The component gallery, drawn on macOS 15 without a window](images/macos-gallery.png)

*The component gallery, drawn on macOS 15 without a window.*

The scenes use the fonts of macOS, and show `⌘` where Linux shows `Ctrl+Shift`. The two systems draw the
same picture: no pixel differs by more than 10%.

### What failed at first

The first runs, [51823546660](https://github.com/aiconsultancy/subspace-bloodwork/actions/runs/51823546660) and
[51823549892](https://github.com/aiconsultancy/subspace-bloodwork/actions/runs/51823549892), had 1442 passed,
1 failed and 27 skipped. No source of the port had to change.

| Problem | Cause | Now |
| --- | --- | --- |
| `many clients can connect before the server takes the first`: 128 connections, not 500 | macOS lets at most 128 connections wait (`kern.ipc.somaxconn`), whatever a program asks | The test expects the limit of the system on macOS, and still 500 on Linux. A client that does not fit tries again after a second |
| 27 tests skipped | `@target(os: "linux")` was there to leave out Windows, and left out macOS too | They run on both. Three of them expect the macOS folders |
| The TLS script stopped on macOS 15, in the second round | OpenSSL 1.1.1 is first on the `PATH` of that image | The workflow uses OpenSSL 3 of Homebrew |

### What is different on macOS

- The first HTTPS request of a program takes 0.2 to 0.3 s longer. Blood reads the trusted certificates
  from the Keychain. On Linux it reads a file, in about 2 ms.
- There is no store for secrets, so a sign-in through the app cannot be kept.
- The disk ignores case. So the tests of the Git checkout in `clients/github` meet the problem that they
  are for: two folders whose names differ only in case. On Linux they cannot.
- `gh` was not tried here, because the runner has no account.

## What a hosted runner cannot show

Nobody sits at the machine, so a run says nothing about:

- a live window: how it opens, moves, resizes and scrolls, and how smooth it is
- real input: the keyboard, the trackpad, an input method, drag and drop, the clipboard
- a prompt of the system, such as that of the Keychain, notifications or the network
- VoiceOver and other assistive tools
- a signed and notarised app, Gatekeeper, and a start from the Finder or the Dock
- other hardware: a hosted runner is a virtual machine with a paravirtual graphics driver
