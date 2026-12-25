# Evaluation of Blood and suco

## Conclusion

### What Blood is ready for now

Small internal tools, and services that stay on one computer, if you accept that an update
can make you rewrite parts of them. Checks take a fraction of a second, tests need no global
state, and a server built here answered 1.8 million requests in 15 minutes without a failure. The same code
passed its tests on Linux and macOS. A desktop app on Linux is ready for a trial by one person:
it worked with a real agent in an automated check, but no person has used it.

### What Blood is not ready for

A public service, an app that other people depend on, or their data. Blood is early pre-alpha.
Its TLS is unaudited and does not check if a certificate was revoked. Clients that stay silent
can lock out the others. A paragraph of text has only one style, Linux has no screen reader
support, and this port can keep secrets on Linux only.

### What would change that

For a desktop app: a week of daily use by a person, better text and screen reader support in
`ui`, and a store for secrets on macOS. For a service: limits for silent clients, and a test
behind a proxy. For the data of other people: an audit of TLS and a stable release. Much of
this depends on Blood's maintainers, who take no outside pull requests.

### When to look again

At the next release of Blood. On 25 December 2026 there was none after 0.0.23. The [update
plan](update-plan.md) measures what one update costs, and that number matters more than any new
feature. If an update is cheap, use Blood for more internal tools. If it is not, wait for a
stable release.

### Suco

The owner of this port also owns suco, so read this part with care. Start with a skill that has
a script. In two small tests it gave the same right answers as suco for a quarter to a half of
the tokens. For several repositories of one person, that skill in the home folder did as well
as suco, with less set-up. The best use of suco here was `land-pr`, which merged 18 pull
requests, but nobody compared it with a script. Look again when suco refuses unknown fields and
gives shorter answers, or when several people need the same function. The last tests used
commit 8b258cc, and suco has changed since.

### What one day could not show

Agents wrote this code, its tests and its reviews in one day. That says nothing about the cost
of maintenance, later breaking changes, slow leaks, or how a person reads the code after some
months. No person did a security review, and no person used the app. Blood's repository was 13
days old.

## About this folder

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
| [skill-test-2.json](skill-test-2.json) | Each valid run of the repeated test, and of the test with two repositories |

`blood run port_check.main -- evaluation` checks `evaluation.json`. It fails for a
result without evidence, an id that is used twice, a gap in the comparison and a link to
a file that does not exist. A person must still judge whether the evidence is good.

## The values in evaluation.json

- `conclusion`: the same text as at the top of this page. The site shows it first. Change both.
- `verdict`: `held`, `partly`, `failed` or `not-tested`.
- `answer`: `yes`, `with-limits`, `no` or `not-tested`. It answers "can you use it for
  this today?".
- `basis`: `used`, or `documents` for a product that we only read about.
- `usage`, optional in each tool: how much agents used an ability, as
  `{ "ability": "blood-gate", "finding": "..", "evidence": [..] }`. The name is a folder
  in `.agents/abilities/`. Give measured numbers only. An ability without an entry shows as not
  tested yet.
- `url`: an `https` address, or a path from the root of this repository.
