# core-secret-service

Keeps the secrets of an app in the keyring of a Linux desktop: GNOME Keyring, KWallet or another
program with the [Secret Service](https://specifications.freedesktop.org/secret-service/latest/)
interface. It is a layer of the service `core.Keychain`.

## Use

In the `package.blood` of the program:

```blood
Dep { name: "core-secret-service", allow_ffi: true }
```

In its `main`:

```blood
provide { std.sys.Host, core_secret_service.LibSecret, core_secret_service.Live } {
    // core.Vault and core.credentials now use the keyring.
}
```

- **Do not call an operation on the task that draws the window.** It waits while a person answers the
  prompt of the keyring, without limit. The other waits have one: 10 seconds for the connection
  to the session bus, and 25 seconds for each answer of a keyring that hangs.
- There is no fallback. Without a keyring each operation fails.
- The program starts without libsecret, and links only the C library. Without
  `libsecret-1.so.0` each operation fails with `NoLibrary`. A package of the app must name it as a
  dependency: `libsecret` on Arch and Fedora, `libsecret-1-0` on Debian and Ubuntu.
- `core_secret_service.Live` fails on macOS and Windows. Provide `core.Keychain.Unavailable` there.

| `core.keychain.Error` | When |
| --- | --- |
| `NoLibrary` | libsecret is not installed |
| `NoService` | The session has no bus, or the bus has no keyring |
| `Locked` | The keyring is locked and did not ask |
| `Cancelled` | A person dismissed the prompt. A keyring that cannot show its prompt says the same |
| `TooLarge` | The secret is longer than 1 MiB |
| `Name` | The service or the account has a NUL |
| `Unavailable` | All other failures: the keyring ended, did not answer, gave a wrong answer, offers no encryption, or has two items for the account |

## The choice: libsecret, not D-Bus in Blood

| | A C binding to libsecret (chosen) | The Secret Service over D-Bus, in Blood |
| --- | --- | --- |
| Security-sensitive code of our own | About 260 lines of C that call libsecret, and a list of its functions | The D-Bus login and message format, the prompts, and the encrypted session: Diffie-Hellman with 1024 bits, HKDF and AES-CBC |
| Cryptography | In libsecret | Blood 0.0.23 has no public AES-CBC or modular power. We would write them, or send secrets without encryption, which the Rust version does not do |
| Memory safety | C is not safe. One file, and Blood sees no pointer | All of it is safe |
| Secret in memory | libsecret locks and clears its copy | We can clear a `Vec`. We cannot lock it |
| Packaging | The desktop must have libsecret. A package with native code must be allowed by each program | Nothing to install, and no `allow_ffi` |
| Faults | An assertion in GLib ends the program | An error, or a trap in Blood |

libsecret has less code of our own where a mistake loses a secret. Its cost is C in the process.

A third way is to start `secret-tool`, as `core.credentials` does for `gh`. It gives exit code 1 for a
secret that is missing and for a prompt that was cancelled, so it cannot say what is wrong.

This package is separate from `core` because in Blood each package on the way to native code must
allow it. In `core`, all packages that use `core` would have to.

### What the C file takes care of

- **Which bus.** libsecret always uses the session bus of the process. Blood passes the address
  that `std.sys.Env` gives, and the C file refuses each other bus. So a test with its own
  environment cannot reach the keyring of a person by mistake.
- **No new bus.** Without a bus GLib starts one with `dbus-launch`. The C file stops before that.
- **The end of the bus.** By default GLib ends the program when the session bus ends. That is off.
- **Encryption.** libsecret accepts a session without encryption. The C file refuses it before it
  sends a secret, as the Rust version does.
- **Two items.** If two items match, nothing is read, replaced or deleted, as in Rust.

## The stored form

One item in the default keyring for each service and account, as in the Rust version:

| | Value |
| --- | --- |
| Attribute `service` | The service, such as `example-app-beta.github` |
| Attribute `username` | The account |
| Label | `keyring:<username>@<service>` |
| Content type | `application/octet-stream` |

**A secret of the Rust app can be read, and the other way round**, if both apps have the same data
name and channel. This was run with `keyring` 4.2.0 and the versions of its dependencies in the
Rust lock file, against GNOME Keyring 51.1: each side read, replaced and deleted an item of the
other.

## Tests

`blood test services/core-secret-service` starts `testing/private_bus.py` for each test. It makes
a D-Bus session of its own, with GNOME Keyring or a scripted keyring, a temporary home, no display
and no service that starts by itself. GCR's test prompter answers the prompts. The keyring of the
person who runs the tests is not used.

They need `python3` with GObject introspection, `dbus-daemon` and libsecret, and those with the real
keyring also `gnome-keyring-daemon` and `libgcr-base-3`. **If one is not installed, a test says so
with `--show-output` and passes without a check.** This makes it fail, and CI has it set:

```sh
SUBSPACE_KEYRING_TESTS=require blood test services/core-secret-service
```

| Against | What |
| --- | --- |
| GNOME Keyring | Save, read, replace, delete, missing, odd values and names, 1 MiB, locked, wrong password, an answer after 12 seconds, cancelled, the first secret of a new user, 200 operations that leave no file or thread open |
| The scripted keyring | Locked without a prompt, no encryption, two items, a wrong answer, an end in the middle of each of 7 methods, also together with the bus, no answer |
| A bus without a keyring, no bus, the wrong bus | `NoService` |
| A bus that accepts a connection and says nothing | `Unavailable` after 10 seconds |

`testing/check-headers.sh` compares the declarations in the C file with the headers of libsecret, if
its development files are installed. Run it after a change of that list.

### Check it on a desktop

This was not run with KWallet, or with the real prompt of a desktop. To do so, make a program with
the `main` above that calls `core.Vault.system(false, "org.example.keyring-check", .None)`, and:

1. Save a secret for the account `check`. Look for `keyring:check@org.example.keyring-check` in
   Seahorse or KWalletManager.
2. Lock the keyring there, and read the secret. Cancel the prompt: the error is `Cancelled`.
3. Read it again and give the password. The secret comes back.
4. Delete it, and look that the item is gone.

## Limits

- Linux only. The keychains of macOS and Windows have no layer. Blood's `ui.desktop` has a binding
  for the macOS Keychain, but `services` may not depend on `ui`.
- The buffers of this package are cleared. The `core.Secret` that the caller gets is a `str`, and
  Blood does not clear it.
- **If the keyring or the session bus ends or hangs while a prompt is open, the call never returns.**
  libsecret 0.21.8 does not see that the keyring is gone. This was seen with GNOME Keyring too, when it
  was killed under its prompt. The cancellation of libsecret does not help: it asks the keyring to
  close the prompt, and waits for the answer. So call the keyring on a task that the app can leave
  behind, never on the one that draws the window.
- When no keyring answers, libsecret 0.21.8 prints
  `g_object_unref: assertion 'G_IS_OBJECT (object)' failed`. The mistake is in libsecret, and has no
  effect.
- In Flatpak, the app needs access to `org.freedesktop.secrets`. This was not tried.
