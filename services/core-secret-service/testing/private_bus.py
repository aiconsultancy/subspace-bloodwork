#!/usr/bin/env python3
"""A private D-Bus session for the tests, with a real or a scripted keyring.

    private_bus.py none                 a bus with no keyring
    private_bus.py silent               a bus that accepts a connection and says nothing
    private_bus.py real [ANSWER...]     GNOME Keyring, unlocked. ANSWER is what the person does at
                                        each prompt: `cancel`, `right` or `wrong` password.
                                        `delay=MS` is the time that each answer takes
    private_bus.py fresh [ANSWER...]    the same, but no keyring was ever made
    private_bus.py fake [KEY=VALUE...]  a scripted service, see `Fake`

It prints `ready ADDRESS`, or `missing WHAT` if a program is not installed. Then it reads commands:
`lock` locks the keyring, `calls` prints the methods that the fake got. It stops everything at the
end of its input.

It cannot reach the session of the user. The bus starts no services, and each program gets a new
environment with a temporary home, without a display and without the address of another bus.
"""
import ctypes
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading

CONFIG = """<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>unix:path=%s/bus</listen><auth>EXTERNAL</auth>
<policy context="default"><allow send_destination="*"/><allow receive_sender="*"/><allow own="*"/></policy>
</busconfig>"""
PASSWORD = "fixture-password"
ROOT = "/org/freedesktop/secrets"
NAME = "org.freedesktop.secrets"
SERVICE = "org.freedesktop.Secret.Service"
ENCRYPTED = "dh-ietf1024-sha256-aes128-cbc-pkcs7"
PRIME = int(
    "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD"
    "EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED"
    "EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE65381FFFFFFFFFFFFFFFF", 16)
INTERFACES = """<node>
<interface name="org.freedesktop.Secret.Service">
 <method name="OpenSession"><arg type="s" direction="in"/><arg type="v" direction="in"/>
  <arg type="v" direction="out"/><arg type="o" direction="out"/></method>
 <method name="SearchItems"><arg type="a{ss}" direction="in"/><arg type="ao" direction="out"/>
  <arg type="ao" direction="out"/></method>
 <method name="Unlock"><arg type="ao" direction="in"/><arg type="ao" direction="out"/>
  <arg type="o" direction="out"/></method>
</interface>
<interface name="org.freedesktop.Secret.Collection">
 <method name="CreateItem"><arg type="a{sv}" direction="in"/><arg type="(oayays)" direction="in"/>
  <arg type="b" direction="in"/><arg type="o" direction="out"/><arg type="o" direction="out"/></method>
</interface>
<interface name="org.freedesktop.Secret.Item">
 <property name="Locked" type="b" access="read"/><property name="Attributes" type="a{ss}" access="read"/>
 <property name="Label" type="s" access="read"/><property name="Created" type="t" access="read"/>
 <property name="Modified" type="t" access="read"/>
 <method name="GetSecret"><arg type="o" direction="in"/><arg type="(oayays)" direction="out"/></method>
 <method name="SetSecret"><arg type="(oayays)" direction="in"/></method>
 <method name="Delete"><arg type="o" direction="out"/></method>
</interface>
<interface name="org.freedesktop.Secret.Prompt">
 <method name="Prompt"><arg type="s" direction="in"/></method><method name="Dismiss"/>
 <signal name="Completed"><arg type="b"/><arg type="v"/></signal>
</interface></node>"""


def missing(what):
    print("missing", what, flush=True)
    sys.exit(0)


def with_parent():
    """The child stops when this program stops, however that happens."""
    ctypes.CDLL(None).prctl(1, signal.SIGKILL)


class Fake:
    """A service that does what the test says. The keys are:

    items=N       how many items match (1)
    locked=1      the items are locked. Unlock gives no prompt, or one that ends with
                  prompt=dismiss or prompt=unlock
    session=plain the service knows no encryption
    exit=METHOD   the service ends in the middle of this method, and the bus stays
    end=METHOD    the service and the bus end in the middle of this method
    hang=METHOD   the service never answers this method
    bad=1         GetSecret answers bytes that are not a secret of this session
    """

    def __init__(self, options, bus):
        self.options, self.bus, self.calls = options, bus, []
        self.unlocked = "locked" not in options
        self.held = []
        node = Gio.DBusNodeInfo.new_for_xml(INTERFACES)
        self.items = ["%s/collection/a/%d" % (ROOT, n) for n in range(int(options.get("items", "1")))]
        paths = [(ROOT, SERVICE), (ROOT + "/aliases/default", "org.freedesktop.Secret.Collection"),
                 (ROOT + "/prompt", "org.freedesktop.Secret.Prompt")]
        for path, name in paths + [(item, "org.freedesktop.Secret.Item") for item in self.items]:
            bus.register_object(path, node.lookup_interface(name), self.call, self.get, None)

    def get(self, _bus, _sender, _path, _interface, name):
        return {"Locked": GLib.Variant("b", not self.unlocked), "Label": GLib.Variant("s", "x"),
                "Attributes": GLib.Variant("a{ss}", {}), "Created": GLib.Variant("t", 0),
                "Modified": GLib.Variant("t", 0)}[name]

    def call(self, _bus, _sender, path, _interface, method, arguments, invocation):
        self.calls.append(method)
        if self.options.get("exit") == method:
            self.bus.close_sync(None)
            return
        if self.options.get("end") == method:
            os._exit(0)
        if self.options.get("hang") == method:
            self.held.append(invocation)
            return
        reply = getattr(self, method)(path, *arguments.unpack())
        if isinstance(reply, str):
            invocation.return_dbus_error(reply, "fixture")
        else:
            invocation.return_value(reply)

    def OpenSession(self, _path, algorithm, _input):
        if algorithm != "plain" and self.options.get("session") == "plain":
            return "org.freedesktop.DBus.Error.NotSupported"
        output = GLib.Variant("s", "")
        if algorithm == ENCRYPTED:
            output = GLib.Variant("ay", pow(2, 0x1234567, PRIME).to_bytes(128, "big"))
        return GLib.Variant("(vo)", (output, ROOT + "/session"))

    def SearchItems(self, _path, _attributes):
        found, none = self.items, []
        return GLib.Variant("(aoao)", (found, none) if self.unlocked else (none, found))

    def Unlock(self, _path, _objects):
        return GLib.Variant("(aoo)", ([], ROOT + "/prompt" if "prompt" in self.options else "/"))

    def Prompt(self, path, _window):
        dismissed = self.options["prompt"] == "dismiss"
        self.unlocked = not dismissed
        result = GLib.Variant("ao", [] if dismissed else self.items)
        GLib.idle_add(lambda: self.bus.emit_signal(
            None, path, "org.freedesktop.Secret.Prompt", "Completed", GLib.Variant("(bv)", (dismissed, result))) and False)
        return None

    def GetSecret(self, _path, session):
        return GLib.Variant("((oayays))", ((session, b"\1" * 16, b"\2" * 32, "text/plain"),))

    def SetSecret(self, _path, _secret):
        return None

    def Delete(self, _path):
        return GLib.Variant("(o)", ("/",))

    def CreateItem(self, _path, _properties, _secret, _replace):
        return GLib.Variant("(oo)", (ROOT + "/collection/a/9", "/"))


def answer_prompts(answers):
    """Starts the test prompter of GCR in this process, and returns its name on the bus."""
    try:
        gcr = ctypes.CDLL("libgcr-base-3.so.1")
        gcr.gcr_mock_prompter_start.restype = ctypes.c_char_p
        name = gcr.gcr_mock_prompter_start().decode()
    except (OSError, AttributeError):
        missing("libgcr-base-3")
    for answer in answers:
        if answer.startswith("delay="):
            gcr.gcr_mock_prompter_set_delay_msec(int(answer[len("delay="):]))
        elif answer == "cancel":
            gcr.gcr_mock_prompter_expect_password_cancel()
        else:
            password = PASSWORD if answer == "right" else "not-the-password"
            gcr.gcr_mock_prompter_expect_password_ok(ctypes.c_char_p(password.encode()), None)
    return name


def start_keyring(kind, answers, home, environment):
    if not shutil.which("gnome-keyring-daemon"):
        missing("gnome-keyring-daemon")
    environment = dict(environment, GNOME_KEYRING_TEST_PROMPTER=answer_prompts(answers))
    command = ["gnome-keyring-daemon", "--foreground", "--components=secrets", "--control-directory", home + "/control"]
    child = subprocess.Popen(command + (["--unlock"] if kind == "real" else []), env=environment, preexec_fn=with_parent,
                             stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    child.stdin.write(PASSWORD.encode() if kind == "real" else b"")
    child.stdin.close()
    return child


def main(kind, options):
    home = tempfile.mkdtemp(prefix="keyring-test-")
    children = []
    try:
        os.mkdir(home + "/run", 0o700)
        environment = {"PATH": "/usr/bin:/bin", "HOME": home, "XDG_RUNTIME_DIR": home + "/run", "LANG": "C.UTF-8",
                       "XDG_DATA_HOME": home + "/data", "XDG_CONFIG_HOME": home + "/config",
                       "XDG_CACHE_HOME": home + "/cache", "GSETTINGS_BACKEND": "memory", "GIO_USE_VFS": "local"}
        # GLib and GCR in this process read them too.
        os.environ.clear()
        os.environ.update(environment)
        with open(home + "/bus.conf", "w") as config:
            config.write(CONFIG % home)
        if not shutil.which("dbus-daemon"):
            missing("dbus-daemon")
        try:
            ctypes.CDLL("libsecret-1.so.0")
        except OSError:
            missing("libsecret")
        if kind == "silent":
            silent = socket.socket(socket.AF_UNIX)
            silent.bind(home + "/bus")
            silent.listen()
            print("ready unix:path=" + home + "/bus", flush=True)
            sys.stdin.read()
            return
        daemon = subprocess.Popen(["dbus-daemon", "--config-file=" + home + "/bus.conf", "--nofork", "--print-address=1"],
                                  env=environment, preexec_fn=with_parent, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        children.append(daemon)
        address = daemon.stdout.readline().strip().split(",")[0]
        environment["DBUS_SESSION_BUS_ADDRESS"] = os.environ["DBUS_SESSION_BUS_ADDRESS"] = address
        fake = None
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        bus.set_exit_on_close(False)
        loop = GLib.MainLoop()
        threading.Thread(target=loop.run, daemon=True).start()
        if kind == "fake":
            fake = Fake(dict(option.split("=", 1) for option in options), bus)
            Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, None, None)
        elif kind != "none":
            children.append(start_keyring(kind, options, home, environment))

        def call(method, arguments=None, path=ROOT, interface=SERVICE, name=NAME):
            return bus.call_sync(name, path, interface, method, arguments, None, Gio.DBusCallFlags.NONE, 5000, None).unpack()

        if kind != "none":
            for _ in range(200):
                if call("NameHasOwner", GLib.Variant("(s)", (NAME,)), "/", "org.freedesktop.DBus", "org.freedesktop.DBus")[0]:
                    break
                threading.Event().wait(0.02)
        print("ready", address, flush=True)
        for line in sys.stdin:
            if line.strip() == "lock":
                call("Lock", GLib.Variant("(ao)", ([call("ReadAlias", GLib.Variant("(s)", ("default",)))[0]],)))
                print("locked", flush=True)
            elif line.strip() == "calls":
                print("calls", *fake.calls, flush=True)
    finally:
        for child in reversed(children):
            child.kill()
            child.wait()
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    with_parent()
    try:
        import gi
        from gi.repository import Gio, GLib
    except ImportError:
        missing("python3-gi")
    main(sys.argv[1], sys.argv[2:])
