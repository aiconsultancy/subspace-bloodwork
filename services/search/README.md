# search

Port of `subspace-search`: private, opt-in, local full-text search over board scopes, on SQLite
through `bsqlite`.

Provide `search.Index.Live(root, app, boards)`. It needs `std.sys.Fs`, `Clock`, `Random`,
`search.Visibility` (`.None` hides nothing) and `search.Reranker` (`.None` has no reranker).
`search.ReferenceKinds.Live` holds the app's reference kinds.

## Why there is no FTS5

The FTS5 of `bsqlite` has `MATCH` with `AND` only. It has no `bm25()`, `snippet()` or prefix
index, and its tokenizer is private. It also has no `max_page_count`, `secure_delete`,
`auto_vacuum` or progress handler, and refuses to write auto-vacuum files. So:

- The index is ordinary tables: `terms(term, document, title, body, metadata)` with counts,
  a length per document and totals. The last query word is a range scan.
- BM25 is computed with SQLite's formula (k1 1.2, b 0.75, IDF floor 1e-6, weights 5, 1, 2;
  smaller is better). As in SQLite, document and average counts cover all stored documents.
- Excerpts follow `snippet()` with 32 tokens.
- The quota is checked with `PRAGMA page_count` in the write transaction before commit.
- Deadlines are checked between statements and rows, so one long statement is not interrupted.

## Differences from Rust

- New format: files end in `.search.sqlite`, `PRAGMA user_version` is 1. Rust files are not
  read or migrated.
- Tokens follow `unicode61 remove_diacritics 2` approximately. Accents are folded with
  `core.search.fold`, which also applies compatibility forms (`ﬁ` matches `fi`, `²` matches
  `2`).
- A writer excludes readers. A read from another instance or process during a write waits up to
  2 s and then fails; Rust reads the previous snapshot.
- The revision file is 16 bytes under an advisory lock, not a memory map. The guarantees are
  the same, across processes too. A check that cannot lock or read it answers invalid.
  `change_stamp` can fail for the same reason.
- `sweep` runs `VACUUM` when pages are free, instead of `incremental_vacuum(128)`. A full
  `VACUUM` rewrites the file.
- Storage usage counts file lengths, not allocated blocks.
- Each call opens its own connection. Writers use the trusted open, which does not verify every
  page first.
- `set_hidden` and `set_hidden_scoped` are the `Visibility` service. `set_reranker` is the
  `Reranker` layer, chosen before the index opens.
- Reference kinds last as long as their layer, not the process.
- `ReferenceIdentity::of_kind` is `from_kind` and `SearchResponse` is `Response` (lint).
- `visibility_changed` fails when the revision file cannot be written. Rust ignores it.
- The file does not shrink on eviction. After a quota is lowered below the current size, writes
  fail until `clear`, or a `sweep`, frees the pages.

## Security

- **Deleted content can stay in the database file.** Rust sets `secure_delete=ON`. `bsqlite`
  cannot overwrite: after a remove, an expiry, an eviction or a replacement, the old bytes stay
  in free pages and free blocks. `clear` and disabling a policy run `VACUUM`, which leaves them
  out of the new file, and `sweep` does the same when pages are free. A small deletion inside a
  page can survive until then.
- No overwrite of the disk: rollback journals are unlinked, not wiped, and `VACUUM` does not
  wipe the blocks of the old content.
- The directory is 0700 and the database and revision files are 0600. Symbolic links in place of
  the storage are refused. Journal files get the default mode of `bsqlite` and the umask; only
  the 0700 directory protects them.

## Tests

The titles match the Rust names, except the two dropped tests. Both test migrations of the Rust
schema, which `bsqlite` cannot write (auto-vacuum):

- `previous_schema_rebuilds_stored_documents_once`
- `a_policy_chosen_before_version_three_is_kept_from_a_board_default`

Adapted:

- `minimum and default quotas admit a fresh windows store write` asserts the 131,072 byte
  allocation and quota floor, not Rust's 24 pages.
- `reader cannot mint valid permit from old sql snapshot during writer transaction` expects the
  reads to fail instead of returning the old document.
- `expired deadline interrupts queries and drop removes the handler` checks the deadline of a
  query; there is no handler to remove.
- Child processes run the same test again with an environment variable.

The process, crash and file mode tests use the real disk. The others use `MemFs`.
