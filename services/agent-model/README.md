# agent_model

Records that chat runtimes and reusable dashboard UI share. Port of the Rust
crate `subspace-agent-model`.

## Differences from Rust

- `ImageAttachment.data` is an owned `Vec<u8>` in place of `Arc<[u8]>`. Move the
  attachment to submit it, and return it in the refusal, to keep the bytes
  without a copy.
