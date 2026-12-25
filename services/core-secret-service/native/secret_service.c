/* Reads, writes and deletes one secret in the Secret Service of the session, with libsecret.
 *
 * libsecret does the parts that are easy to get wrong: the D-Bus protocol, the encrypted session,
 * the prompts and the memory of a secret, which it locks and clears. This file only calls it.
 *
 * libsecret is loaded when it is first needed. A program that contains this file therefore starts
 * on a computer without libsecret, and needs no headers of it to build. The declarations below are
 * those of its stable interface; `testing/check-headers.sh` compares them with the real ones.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#ifdef SUBSPACE_CHECK_HEADERS
#include <libsecret/secret.h>
#undef g_free
#undef g_strndup
#else
typedef int gboolean;
typedef uint32_t GQuark;
typedef struct GError { GQuark domain; int code; char *message; } GError;
typedef struct GList { void *data; struct GList *next; struct GList *prev; } GList;
typedef struct GHashTable GHashTable;
typedef struct GMainContext GMainContext;
typedef struct GSource GSource;
typedef struct GObject GObject;
typedef struct GAsyncResult GAsyncResult;
typedef struct GVariant GVariant;
typedef struct GCancellable GCancellable;
typedef struct GDBusConnection GDBusConnection;
typedef struct GDBusMessage GDBusMessage;
typedef struct SecretService SecretService;
typedef struct SecretItem SecretItem;
typedef struct SecretValue SecretValue;
typedef struct SecretSchema SecretSchema;
typedef size_t GType;
typedef unsigned GBusType;
typedef unsigned SecretServiceFlags;
typedef unsigned SecretSearchFlags;
typedef void (*GDestroyNotify)(void *);
typedef gboolean (*GSourceFunc)(void *);
typedef void (*GAsyncReadyCallback)(GObject *, GAsyncResult *, void *);
typedef unsigned (*GHashFunc)(const void *);
typedef gboolean (*GEqualFunc)(const void *, const void *);
typedef GDBusMessage *(*GDBusMessageFilterFunction)(GDBusConnection *, GDBusMessage *, gboolean, void *);
enum { G_BUS_TYPE_SESSION = 2 };
enum { G_DBUS_ERROR_SERVICE_UNKNOWN = 2, G_DBUS_ERROR_NAME_HAS_NO_OWNER = 3 };
enum { G_DBUS_ERROR_SPAWN_EXEC_FAILED = 23, G_DBUS_ERROR_SPAWN_FILE_INVALID = 33 };
enum { SECRET_SERVICE_OPEN_SESSION = 2, SECRET_SEARCH_ALL = 2, SECRET_ERROR_IS_LOCKED = 2 };
#endif

#define FUNCTIONS(F) \
    F(void, g_free, (void *)) \
    F(char *, g_strndup, (const char *, size_t)) \
    F(char *, g_strconcat, (const char *, ...)) \
    F(void *, g_malloc0, (size_t)) \
    F(void, g_error_free, (GError *)) \
    F(unsigned, g_str_hash, (const void *)) \
    F(gboolean, g_str_equal, (const void *, const void *)) \
    F(GHashTable *, g_hash_table_new, (GHashFunc, GEqualFunc)) \
    F(gboolean, g_hash_table_insert, (GHashTable *, void *, void *)) \
    F(void, g_hash_table_unref, (GHashTable *)) \
    F(void, g_list_free_full, (GList *, GDestroyNotify)) \
    F(void, g_object_unref, (void *)) \
    F(GMainContext *, g_main_context_new, (void)) \
    F(void, g_main_context_push_thread_default, (GMainContext *)) \
    F(void, g_main_context_pop_thread_default, (GMainContext *)) \
    F(gboolean, g_main_context_iteration, (GMainContext *, gboolean)) \
    F(void, g_main_context_unref, (GMainContext *)) \
    F(GVariant *, g_variant_get_child_value, (GVariant *, size_t)) \
    F(gboolean, g_variant_get_boolean, (GVariant *)) \
    F(gboolean, g_variant_check_format_string, (GVariant *, const char *, gboolean)) \
    F(void, g_variant_unref, (GVariant *)) \
    F(GSource *, g_timeout_source_new, (unsigned)) \
    F(void, g_source_set_callback, (GSource *, GSourceFunc, void *, GDestroyNotify)) \
    F(unsigned, g_source_attach, (GSource *, GMainContext *)) \
    F(void, g_source_destroy, (GSource *)) \
    F(void, g_source_unref, (GSource *)) \
    F(GCancellable *, g_cancellable_new, (void)) \
    F(void, g_cancellable_cancel, (GCancellable *)) \
    F(void, g_bus_get, (GBusType, GCancellable *, GAsyncReadyCallback, void *)) \
    F(GDBusConnection *, g_bus_get_finish, (GAsyncResult *, GError **)) \
    F(void, g_dbus_connection_set_exit_on_close, (GDBusConnection *, gboolean)) \
    F(unsigned, g_dbus_connection_add_filter, \
      (GDBusConnection *, GDBusMessageFilterFunction, void *, GDestroyNotify)) \
    F(void, g_dbus_connection_remove_filter, (GDBusConnection *, unsigned)) \
    F(GQuark, g_dbus_error_quark, (void)) \
    F(const char *, g_dbus_message_get_interface, (GDBusMessage *)) \
    F(const char *, g_dbus_message_get_member, (GDBusMessage *)) \
    F(GVariant *, g_dbus_message_get_body, (GDBusMessage *)) \
    F(GQuark, secret_error_get_quark, (void)) \
    F(GType, secret_service_get_type, (void)) \
    F(SecretService *, secret_service_open_sync, \
      (GType, const char *, SecretServiceFlags, GCancellable *, GError **)) \
    F(const char *, secret_service_get_session_algorithms, (SecretService *)) \
    F(GList *, secret_service_search_sync, \
      (SecretService *, const SecretSchema *, GHashTable *, SecretSearchFlags, GCancellable *, GError **)) \
    F(int, secret_service_unlock_sync, (SecretService *, GList *, GCancellable *, GList **, GError **)) \
    F(gboolean, secret_service_store_sync, \
      (SecretService *, const SecretSchema *, GHashTable *, const char *, const char *, SecretValue *, \
       GCancellable *, GError **)) \
    F(gboolean, secret_item_get_locked, (SecretItem *)) \
    F(gboolean, secret_item_load_secret_sync, (SecretItem *, GCancellable *, GError **)) \
    F(SecretValue *, secret_item_get_secret, (SecretItem *)) \
    F(gboolean, secret_item_set_secret_sync, (SecretItem *, SecretValue *, GCancellable *, GError **)) \
    F(gboolean, secret_item_delete_sync, (SecretItem *, GCancellable *, GError **)) \
    F(SecretValue *, secret_value_new, (const char *, ptrdiff_t, const char *)) \
    F(const char *, secret_value_get, (SecretValue *, size_t *)) \
    F(void, secret_value_unref, (void *))

#ifdef SUBSPACE_CHECK_HEADERS
#define F(result, name, arguments) \
    _Static_assert(__builtin_types_compatible_p(__typeof__(&name), result(*) arguments), #name);
FUNCTIONS(F)
#undef F
_Static_assert(offsetof(GError, code) == 4 && offsetof(GError, message) == 8, "GError");
_Static_assert(offsetof(GList, data) == 0 && offsetof(GList, next) == 8, "GList");
_Static_assert(G_BUS_TYPE_SESSION == 2, "GBusType");
_Static_assert(G_DBUS_ERROR_SERVICE_UNKNOWN == 2 && G_DBUS_ERROR_NAME_HAS_NO_OWNER == 3, "GDBusError");
_Static_assert(G_DBUS_ERROR_SPAWN_EXEC_FAILED == 23 && G_DBUS_ERROR_SPAWN_FILE_INVALID == 33, "GDBusError");
_Static_assert(SECRET_SERVICE_OPEN_SESSION == 2 && SECRET_SEARCH_ALL == 2 && SECRET_ERROR_IS_LOCKED == 2, "Secret");
#endif

static struct {
#define F(result, name, arguments) result(*name) arguments;
    FUNCTIONS(F)
#undef F
} lib;
static int loaded;

static void load(void) {
    void *handle = dlopen("libsecret-1.so.0", RTLD_NOW | RTLD_LOCAL);
    if (!handle) return;
#define F(result, name, arguments) \
    if (!(*(void **)&lib.name = dlsym(handle, #name))) return;
    FUNCTIONS(F)
#undef F
    loaded = 1;
}

/* The same numbers are in secret_service.blood. */
enum status {
    DONE = 0,
    NOT_FOUND = 1,
    NO_LIBRARY = 2,
    NO_SERVICE = 3,
    LOCKED = 4,
    CANCELLED = 5,
    TOO_LARGE = 6,
    FAILED = 7,
};

/* The time for the login to the session bus, before the keyring can ask anything of a person. */
enum { CONNECT_MS = 10000 };

/* One operation, from the connection to the matching items. */
struct call {
    GMainContext *context;
    GDBusConnection *bus;
    unsigned filter;
    int *dismissed; /* The connection owns it. */
    SecretService *service;
    GHashTable *attributes;
    char *account;
    char *service_name;
    GList *items;
};

/* Whether `bus` is the address that GLib takes for the session bus of this process. libsecret can
 * use no other bus, so a caller that means another one, such as a test, must not get through.
 * Without the variable and without the socket, GLib would start a new bus with `dbus-launch`. */
static int is_session_bus(const char *bus) {
    const char *address = getenv("DBUS_SESSION_BUS_ADDRESS");
    if (address && *address) return !strcmp(address, bus);
    const char *folder = getenv("XDG_RUNTIME_DIR");
    static const char prefix[] = "unix:path=";
    if (!folder || !*folder || strncmp(bus, prefix, sizeof prefix - 1)) return 0;
    const char *path = bus + sizeof prefix - 1;
    size_t length = strlen(folder);
    struct stat socket;
    return !strncmp(path, folder, length) && !strcmp(path + length, "/bus") && !stat(path, &socket) &&
           S_ISSOCK(socket.st_mode) && socket.st_uid == geteuid();
}

struct login {
    GCancellable *cancellable;
    GDBusConnection *bus;
    int done;
    int late;
};

static gboolean give_up(void *data) {
    struct login *login = data;
    login->late = 1;
    lib.g_cancellable_cancel(login->cancellable);
    return 0;
}

static void finish_login(GObject *source, GAsyncResult *result, void *data) {
    (void)source;
    struct login *login = data;
    login->bus = lib.g_bus_get_finish(result, NULL);
    login->done = 1;
}

/* Connects to the session bus. GLib alone waits without limit for a bus that accepts the connection
 * and then says nothing. */
static enum status connect_bus(struct call *call) {
    struct login login = {.cancellable = lib.g_cancellable_new()};
    GSource *timer = lib.g_timeout_source_new(CONNECT_MS);
    lib.g_source_set_callback(timer, give_up, &login, NULL);
    lib.g_source_attach(timer, call->context);
    lib.g_bus_get(G_BUS_TYPE_SESSION, login.cancellable, finish_login, &login);
    while (!login.done) lib.g_main_context_iteration(call->context, 1);
    lib.g_source_destroy(timer);
    lib.g_source_unref(timer);
    lib.g_object_unref(login.cancellable);
    call->bus = login.bus;
    if (call->bus) return DONE;
    return login.late ? FAILED : NO_SERVICE;
}

/* Notes that a person dismissed a prompt: libsecret does not report it. Runs on GLib's thread. */
static GDBusMessage *note_dismissal(GDBusConnection *bus, GDBusMessage *message, gboolean incoming, void *data) {
    (void)bus;
    const char *interface = lib.g_dbus_message_get_interface(message);
    const char *member = lib.g_dbus_message_get_member(message);
    GVariant *body = lib.g_dbus_message_get_body(message);
    if (incoming && body && interface && member && !strcmp(interface, "org.freedesktop.Secret.Prompt") &&
        !strcmp(member, "Completed") && lib.g_variant_check_format_string(body, "(bv)", 0)) {
        GVariant *dismissed = lib.g_variant_get_child_value(body, 0);
        if (lib.g_variant_get_boolean(dismissed)) __atomic_store_n((int *)data, 1, __ATOMIC_SEQ_CST);
        lib.g_variant_unref(dismissed);
    }
    return message;
}

/* The status for a step that failed. Frees `error`, whose text can hold names. */
static enum status failure(const struct call *call, GError *error) {
    enum status status = FAILED;
    if (error) {
        if (error->domain == lib.g_dbus_error_quark()) {
            int code = error->code;
            if (code == G_DBUS_ERROR_SERVICE_UNKNOWN || code == G_DBUS_ERROR_NAME_HAS_NO_OWNER ||
                (code >= G_DBUS_ERROR_SPAWN_EXEC_FAILED && code <= G_DBUS_ERROR_SPAWN_FILE_INVALID))
                status = NO_SERVICE;
        } else if (error->domain == lib.secret_error_get_quark() && error->code == SECRET_ERROR_IS_LOCKED) {
            status = LOCKED;
        }
        lib.g_error_free(error);
    }
    if (call->dismissed && __atomic_load_n(call->dismissed, __ATOMIC_SEQ_CST)) status = CANCELLED;
    return status;
}

/* A copy that ends with a NUL, or NULL when the text has one: it would name another item. */
static char *text_of(const uint8_t *text, size_t length) {
    if (length && memchr(text, 0, length)) return NULL;
    return lib.g_strndup(length ? (const char *)text : "", length);
}

static enum status unlock(const struct call *call) {
    if (!lib.secret_item_get_locked(call->items->data)) return DONE;
    GError *error = NULL;
    if (lib.secret_service_unlock_sync(call->service, call->items, NULL, NULL, &error) == 1) return DONE;
    enum status status = failure(call, error);
    return status == FAILED && !error ? LOCKED : status;
}

/* Finds the item. DONE means that `items` has exactly one, and that it is unlocked. */
static enum status open_call(struct call *call, const uint8_t *bus, size_t bus_length, const uint8_t *service,
                             size_t service_length, const uint8_t *account, size_t account_length) {
    static pthread_once_t once = PTHREAD_ONCE_INIT;
    pthread_once(&once, load);
    if (!loaded) return NO_LIBRARY;
    /* GLib leaves work for the thread's context, which would keep the connection open forever. */
    call->context = lib.g_main_context_new();
    lib.g_main_context_push_thread_default(call->context);

    char *address = text_of(bus, bus_length);
    int ours = address && is_session_bus(address);
    lib.g_free(address);
    if (!ours) return NO_SERVICE;
    call->service_name = text_of(service, service_length);
    call->account = text_of(account, account_length);
    if (!call->service_name || !call->account) return FAILED;

    enum status status = connect_bus(call);
    if (status != DONE) return status;
    GError *error = NULL;
    /* By default GLib ends the program when the session bus goes away. */
    lib.g_dbus_connection_set_exit_on_close(call->bus, 0);
    call->dismissed = lib.g_malloc0(sizeof *call->dismissed);
    call->filter = lib.g_dbus_connection_add_filter(call->bus, note_dismissal, call->dismissed, lib.g_free);

    /* D-Bus waits 25 seconds for an answer to each call, and without limit for a person. */
    call->service = lib.secret_service_open_sync(lib.secret_service_get_type(), NULL, SECRET_SERVICE_OPEN_SESSION, NULL, &error);
    if (!call->service) return failure(call, error);
    /* libsecret accepts a session without encryption. The Rust version does not. */
    const char *algorithm = lib.secret_service_get_session_algorithms(call->service);
    if (!algorithm || strcmp(algorithm, "dh-ietf1024-sha256-aes128-cbc-pkcs7")) return FAILED;

    call->attributes = lib.g_hash_table_new(lib.g_str_hash, lib.g_str_equal);
    lib.g_hash_table_insert(call->attributes, (void *)"service", call->service_name);
    lib.g_hash_table_insert(call->attributes, (void *)"username", call->account);
    call->items = lib.secret_service_search_sync(call->service, NULL, call->attributes, SECRET_SEARCH_ALL, NULL, &error);
    if (error) return failure(call, error);
    if (!call->items) return NOT_FOUND;
    if (call->items->next) return FAILED; /* Two items match, and nothing says which one is ours. */
    return unlock(call);
}

static int32_t close_call(struct call *call, enum status status) {
    if (!call->context) return status;
    lib.g_list_free_full(call->items, lib.g_object_unref);
    if (call->attributes) lib.g_hash_table_unref(call->attributes);
    if (call->service) lib.g_object_unref(call->service);
    if (call->bus) {
        lib.g_dbus_connection_remove_filter(call->bus, call->filter);
        lib.g_object_unref(call->bus);
    }
    lib.g_free(call->service_name);
    lib.g_free(call->account);
    while (lib.g_main_context_iteration(call->context, 0)) {}
    lib.g_main_context_pop_thread_default(call->context);
    lib.g_main_context_unref(call->context);
    return status;
}

#define NAME_PARAMETERS \
    const uint8_t *bus, size_t bus_length, const uint8_t *service, size_t service_length, const uint8_t *account, \
        size_t account_length
#define NAMES bus, bus_length, service, service_length, account, account_length

/* Copies the secret into `out`, which the caller clears. */
int32_t subspace_secret_read(NAME_PARAMETERS, uint8_t *out, size_t capacity, uint64_t *length) {
    struct call call = {0};
    GError *error = NULL;
    enum status status = open_call(&call, NAMES);
    if (status == DONE) {
        SecretValue *value = NULL;
        if (lib.secret_item_load_secret_sync(call.items->data, NULL, &error))
            value = lib.secret_item_get_secret(call.items->data);
        if (value) {
            size_t size = 0;
            const char *secret = lib.secret_value_get(value, &size);
            if (size > capacity) status = TOO_LARGE;
            else if (size) memcpy(out, secret, size);
            *length = size;
            lib.secret_value_unref(value);
        } else {
            status = failure(&call, error);
        }
    }
    return close_call(&call, status);
}

/* Replaces the secret of the item, or makes the item in the default keyring. */
int32_t subspace_secret_write(NAME_PARAMETERS, const uint8_t *secret, size_t secret_length) {
    struct call call = {0};
    GError *error = NULL;
    enum status status = open_call(&call, NAMES);
    if (status == DONE || status == NOT_FOUND) {
        /* libsecret keeps this copy in memory that is not swapped out, and clears it. */
        SecretValue *value = lib.secret_value_new((const char *)secret, (ptrdiff_t)secret_length, "application/octet-stream");
        gboolean saved;
        if (status == DONE) {
            saved = lib.secret_item_set_secret_sync(call.items->data, value, NULL, &error);
        } else {
            char *label = lib.g_strconcat("keyring:", call.account, "@", call.service_name, NULL);
            saved = lib.secret_service_store_sync(call.service, NULL, call.attributes, "default", label, value, NULL, &error);
            lib.g_free(label);
        }
        lib.secret_value_unref(value);
        status = saved ? DONE : failure(&call, error);
    }
    return close_call(&call, status);
}

/* An item that is not there is not an error. */
int32_t subspace_secret_delete(NAME_PARAMETERS) {
    struct call call = {0};
    GError *error = NULL;
    enum status status = open_call(&call, NAMES);
    if (status == DONE && !lib.secret_item_delete_sync(call.items->data, NULL, &error)) status = failure(&call, error);
    return close_call(&call, status == NOT_FOUND ? DONE : status);
}
