import { Schema } from "effect";

export class CrateNotFound extends Schema.TaggedError<CrateNotFound>()(
  "CrateNotFound",
  { path: Schema.String, reason: Schema.String },
) {}

export class ManifestInvalid extends Schema.TaggedError<ManifestInvalid>()(
  "ManifestInvalid",
  { path: Schema.String, issue: Schema.String },
) {}

export class SourceUnreadable extends Schema.TaggedError<SourceUnreadable>()(
  "SourceUnreadable",
  { path: Schema.String, reason: Schema.String },
) {}
