# web

Bounded, SSRF-safe web reads and the provider boundary for optional web search. Port of the Rust
crate `subspace-web`.

> **Warning.** TLS comes from Blood's `pkg/tls` through `http.tls.Live`. It is early pre-alpha and
> unaudited. Do not rely on it in production.

## Use

```blood
let client = web.Client.new(web.Policy { allowed_hosts: ["example.com", "*.example.org"] })
let process = web.Limit.new() // one per process, shared by all clients
let page = client.read(mut process, "https://example.com/")?
```

`read` needs `std.sys.Net`, `Clock`, `Poll`, `Random`, `TlsRoots` and `Dns`.

## How SSRF is stopped

- The URL must use HTTPS, have no user information and name a host on the allow list.
- `web.PublicLookup` is the only resolver the transport sees. It resolves a name once, refuses the
  whole answer if one address is not public, and the transport dials only those addresses.
- Each redirect hop gets the same checks and its own lookup.
- IPv4 refuses the special-purpose ranges. IPv6 passes only global unicast (`2000::/3`) without
  `2001::/23`, `2001:db8::/32`, `2002::/16` and `3fff::/20`.

## Dependencies

| Package | Caps | Use |
|---|---|---|
| `http` | `.Clock .Fs .Net .Process .Random .Scheduler` | `HttpStream`, `HostLookup` |
| `http.tls` | `.Clock .Fs .Net .Process .Random .Scheduler` | TLS 1.3 client |
| `ratelimit` | none | token buckets |

Grants: `http > schedule` `.Clock`; `http > tls` `.Fs`; `http > tls.io` `.Fs .Net`.

## Limits of the TLS stack

- TLS 1.3 only. A server that offers only TLS 1.2 cannot be read.
- Certificate revocation is not checked (no OCSP, no CRL).
- Trust anchors are the roots of the operating system.
- The tests do not exercise certificate or host name verification. They rely on `pkg/tls`.

## Differences from Rust

- Connections use IPv4 only, a limit of Blood's HTTP client. An IPv6-only host fails.
- No proxy is used. The Rust crate took one from the environment through `ureq`.
- The address filter refuses more: documentation, benchmarking, reserved, NAT64, 6to4, Teredo,
  IPv4-mapped and IPv4-compatible addresses, and all IPv6 outside global unicast.
- A bracketed IPv6 literal that is not public is refused when the URL is checked.
- An empty list of addresses is not public.
- A response with a `Content-Encoding` other than `identity` is refused. Rust did not decompress
  and returned the bytes as text.
- The User-Agent is `subspace-web`.
- A DNS lookup is not bounded by the 10 second deadline.
- The process rate limit is a `web.Limit` that the caller creates and passes in. It refills
  continuously, one read per 6 seconds. Rust refilled from a timestamp that it reset.
- Errors are the closed enum `web.Error`. `message()` gives the Rust text.
- URLs are parsed by `std.url` (WHATWG), and the request is sent without the fragment.
- `Client.policy()` returns a copy.

No Rust test is dropped or merged.
