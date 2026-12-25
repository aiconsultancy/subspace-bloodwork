# client-test-support

Offline HTTP answers for client tests. Port of the Rust crate `subspace-client-test-support`. Only
`test_deps` may name it.

```blood
priv layer SignedIn: client_test_support.Answers {
    fn reply(request: http.ClientRequest, _earlier: [http.ClientRequest]) -> http.StubReply {
        match client_test_support.line(request) {
            "GET /user" => client_test_support.json(200, r#"{"login":"ann"}"#),
            _ => client_test_support.json(404, "{}"),
        }
    }
}

test "reads the login" {
    provide { http.Client.Stub(.empty()), client_test_support.Mock, SignedIn } {
        // Code that needs http.Client runs here.
        assert client_test_support.requests().len() == 1
    }
}
```

`json`, `json_with` and `bytes` build an answer and `disconnect` closes the connection without one.
`line`, `target`, `body` and `header` read a request.

## Differences from Rust

- Rust starts a server on `127.0.0.1` and the client opens a socket. Here a layer answers
  `http.Client` calls in memory. A test needs no port, thread or clock and cannot reach the network.
  It also means that these tests do not cover sockets, HTTP framing or TLS.
- An answer gets the earlier requests as an argument. Rust closures counted them in an atomic.
- Requests in a batch are answered one at a time, in order. Rust answered them in parallel.
- An answer with status 0 closed the connection in Rust. Here it is `disconnect()`.