# Evaluation of Blood and suco

This folder says what the port shows about [Blood](https://github.com/anomalyco/blood)
and [suco](https://github.com/aiconsultancy/suco). It helps the owner decide whether to
build with either tool. It is a living document: a result that nobody checked says so.

| File | Holds |
| --- | --- |
| [blood.md](blood.md) | Blood's claims, each with a verdict, and when to use it |
| [suco.md](suco.md) | The same for suco, and a comparison with its alternatives |
| [friction.md](friction.md) | Each problem with Blood, its workaround and its upstream issue |
| [update-plan.md](update-plan.md) | What to measure when the port moves to the next release of Blood |
| [evaluation.json](evaluation.json) | The facts for the site's Evaluation page |
| [measurements.jsonl](measurements.jsonl), [measure.py](measure.py) | Each measured run, and the script |
| [load-test.json](load-test.json) | The load test of the MCP server, in Blood and in Rust |
| [skill-test.json](skill-test.json), [skill-test](skill-test) | Each run of the skills test, and its prompts, skills and scripts |

`blood run port_check.main -- evaluation` checks `evaluation.json`. It fails for a
result without evidence, an id that is used twice, a gap in the comparison and a link to
a file that does not exist. A person must still judge whether the evidence is good.

## The values in evaluation.json

- `verdict`: `held`, `partly`, `failed` or `not-tested`.
- `answer`: `yes`, `with-limits`, `no` or `not-tested`. It answers "can you use it for
  this today?".
- `basis`: `used`, or `documents` for a product that we only read about.
- `usage`, optional in each tool: how much agents used an ability, as
  `{ "ability": "blood-gate", "finding": "..", "evidence": [..] }`. The name is a folder
  in `.agents/abilities/`. Give measured numbers only. An ability without an entry shows as not
  tested yet.
- `url`: an `https` address, or a path from the root of this repository.
