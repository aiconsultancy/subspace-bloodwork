# contracts

Typed, versioned contracts between boards. Port of the Rust crate
`subspace-contracts`. The package needs no host access.

```blood
let key = contracts.issues.Resolve.key()
key.label() // issues@1/resolve
```

## Differences from Rust

- `Contract` is a record, `{ name, version }`, and each contract module has a
  `CONTRACT` constant. A message type implements `Event` or `Request<Answer>`
  with one `key()` function. `MessageKey` holds the contract.
- `IssueSummary` and `PullRequestDetails` are records with default values in
  place of non-exhaustive structs with `with_*` builders. The three tests of the
  builders keep their titles and assertions but set the fields directly.
- `IssueProgress` and `CheckCounts` have private fields. `new` limits the first
  number to the total.
- `IssueReference` has `from` and `to` in place of a `Range`.
- `decisions.comment_link` and `from_comment_link` are `CommentRef.link` and
  `CommentRef.from_link`.
- `ResolvePullRequests.refresh` is `with_refresh`, and `refresh_requested` is
  `is_refresh`.
- `std.url` writes every opaque origin as `null`. `IssueScope` refuses these
  origins, because Rust's `url` crate never treats two of them as equal.
- A malformed escape in the query of a navigation URL is refused. Rust decodes
  it with a replacement character.
