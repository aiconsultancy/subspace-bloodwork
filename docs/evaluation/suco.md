# suco

What this port shows about [suco](https://github.com/aiconsultancy/suco), and how it
compares with skills, scripts, Alchemy and Swamp. The owner of this repository also owns
suco, so this text looks for reasons not to use it first.

[docs/suco.md](../suco.md) belongs to the suco work. It has the set-up, the seven abilities
of this port, their measured use, and the full list of defects. This page does not repeat them.

**Versions.** The port used suco 1de2fb1 of 23 December 2026, and from
[#51](https://github.com/aiconsultancy/subspace-bloodwork/pull/51) on 6ba1b8b, which is after
0.3.0. The first test against skills and each "now" on this page use 0.3.0. The plugin, the
repeated test and the test with two repositories use 8b258cc of 25 December, 12:06.
**Suco changes fast**: five more changes came until 18:48 that day, and two of them change how
abilities are trusted. Nothing here was tested with them.

## Short answer

- **For one repository, a skill with a script is enough.** In the test below it gave the
  same answers as suco with 23% of the tokens on the first task. It needs no installation
  and works in each agent that reads skills and has a shell.
- **Prose alone is expensive when the work needs logic.** In the first task each agent wrote
  its own scripts first. The answers were right, at eight times the tokens of the ready
  script. When the work is three commands, prose costs less than suco.
- **For several repositories of one person, a skill in the home folder is enough too.** It did
  the same as suco with less set-up.
- **What is left for suco is narrow**: functions with a checked result and a history of runs,
  where a wrong step is costly, or where several people need the same function. Nobody tested the
  second case.
- **The best case so far is `land-pr`**, which merges a pull request only if all checks pass. Six
  leads landed 18 pull requests with it, and none of the runs failed. Nobody compared it with a
  script.
- Suco does not make an answer more true. The abilities said that `charts` was complete
  while eleven chart types were missing, because they compare names of tests only.

## The claims

| Claim | Verdict | Finding |
| --- | --- | --- |
| Input, output and errors have a Schema | Partly | A path such as `../x` is refused before code runs, and an unexpected form of Blood's output gave an error and not a wrong count. A misspelt field name is accepted without a message, also in 0.3.0 and 6ba1b8b |
| An ability can use other abilities | Held | `port-status` calls three others and has no code for processes |
| Suco keeps the name, start and result of each run | Held | `inspect-runs` showed the last five runs with each step. It keeps no input or output unless the ability asks for it, now with `keepResults` |
| Suco is a plugin for Claude Code, Codex and OpenCode | Partly | The plugin works in OpenCode 2.3.0 and 2.6.7. Claude Code and Codex are not tested |
| An ability is better than a skill | Failed, in one small test | Suco does not claim this. The owner asked. See below |

## Suco in this port

The plugin was not installed for the first part of the port. The abilities were merged at
10:11, 24 minutes after the start. Without the plugin, each lead needed a shell wrapper, and
three of them wrote their own. The rule to look for an ability first came at 11:52, with
[#37](https://github.com/aiconsultancy/subspace-bloodwork/pull/37). By then the services were
ported.

What the leads reported:

- **It made work easy to split.** `check-port-parity` lists the missing tests of some
  modules, with file and line. The Services lead gave parts of `core` to several agents
  that way, and found six tests that no agent had. `port-status` gave one result for the
  gate and the parity in each pull request.
- **It saved context.** The UI lead got short results from `blood-gate` where Blood's own
  output had hundreds of lines.
- **It gave false confidence once.** `port-status` said `complete` for `charts` in
  [#15](https://github.com/aiconsultancy/subspace-bloodwork/pull/15). Eleven chart types
  were missing. [#16](https://github.com/aiconsultancy/subspace-bloodwork/pull/16)
  corrected the status, and [#27](https://github.com/aiconsultancy/subspace-bloodwork/pull/27)
  added the types. The contract says that only names are compared. The word `complete` says
  more than that.
- **It hides a wait.** `blood-gate` prints nothing while it waits for the shared lock. A
  test of the abilities ran out of its 120 seconds for that reason.
- **It found an error of ours.** `map-rust-crate` counted 11 tests less than `parity.json`,
  which had counted tests in `examples/`
  ([#13](https://github.com/aiconsultancy/subspace-bloodwork/pull/13)).

`port-check`, a program in this repository, gives the same parity numbers. That part of the
work was done twice.

### Measured use

From the run history of suco, 25 December, 10:09 to 12:31, without the runs of the suco lead. The
numbers are those of [docs/suco.md](../suco.md#measured-use), which says who made the calls.

| Ability | Called by an agent | Called by another ability | What the number hides |
| --- | --- | --- | --- |
| `check-port-parity` | 60 | 14 | 14 of the 60 are one cross-check of `parity.json` |
| `map-rust-crate` | 57 | 88 | 55 of the 57 are that cross-check. Almost nobody calls it alone |
| `blood-gate` | 34 | 14 | Two leads ran `blood` by hand. The gate left out `port-check` then |
| `port-status` | 14 | 0 | One script of one lead |
| `trace-feature-use`, `compare-with-rust`, `land-pr` | 0 | 0 | They came after this time |

So agents used two abilities by choice, for the list of missing tests and for the gate.

**`land-pr` in real use.** It merges `main` into the branch, runs the gate, pushes, waits for CI on
that commit, and merges. The run history shows 36 runs from 13:04 to 19:07, all successful: a dry run
and a landing for each of [#51](https://github.com/aiconsultancy/subspace-bloodwork/pull/51) and
[#53](https://github.com/aiconsultancy/subspace-bloodwork/pull/53) to
[#69](https://github.com/aiconsultancy/subspace-bloodwork/pull/69). Before, one lead had a script of 60
lines for this, and the others typed the steps. Two limits:

- No landing met a conflict or a failed check, so these paths ran only in its tests.
- It trusts a green check. [#59](https://github.com/aiconsultancy/subspace-bloodwork/pull/59) landed with
  17 tests that passed in CI without checking anything, and
  [#60](https://github.com/aiconsultancy/subspace-bloodwork/pull/60) corrected that.
  Then a test of #60 hung on `main` by chance, and `main` was red until
  [#63](https://github.com/aiconsultancy/subspace-bloodwork/pull/63).

## Is it better than a skill?

A test with one small model, two real tasks of this port, and three ways to help the model.
**The result is indicative**: one model, one harness, few runs, and tasks that suit a tool.

- **Tasks.** 1: which Rust tests of `services/core` does the port lack, and which did it
  drop? The answer has 392, 35 and 7, and 35 titles. 2: do the checks of `services/web`
  pass? The copy had one planted lint warning and one planted failing test.
- **Set-ups.** *Prose*: a skill of 23 lines with the rules. *Script*: a skill of 24 lines and
  two scripts of 60 lines together. *Suco*: suco 0.3.0 as a plugin, with its own skill and
  the four abilities of this port.
- **The same for all**: the model that the harness names Claude Haiku 5.5, OpenCode 2.6.7 with
  an empty home folder, the same prompt, and a new copy of `services` and `clients` at 4d377ae,
  without `AGENTS.md` and `docs`. The prompt says "look first for a skill or a tool that does
  this". One agent ran at a time for each task.
- **Correct** means that each number and each title or place is right. Tokens are the sum
  over all steps, and most are cached input.

Medians. The seconds of task 2 include the wait for the shared build lock, so do not compare them.

**Task 1, missing tests**

| | Correct | Tool calls | Tokens | Output tokens | Seconds |
| --- | --- | --- | --- | --- | --- |
| Prose skill | 5 of 5 | 10 | 293,735 | 8,720 | 49.7 (33.9 to 57.8) |
| Skill with a script | 5 of 5 | 2 | 34,840 | 2,478 | 14.5 (9.4 to 19.1) |
| suco | 5 of 5 | 6 | 149,583 | 4,721 | 25.8 (22.6 to 27.6) |

**Task 2, the checks**

| | Correct | Tool calls | Tokens | Output tokens | Seconds |
| --- | --- | --- | --- | --- | --- |
| Prose skill | 3 of 3 | 4 | 53,859 | 1,319 | 161 (79.5 to 271) |
| Skill with a script | 3 of 3 | 2 | 31,134 | 790 | 41.6 (38.4 to 131) |
| suco | 3 of 3 | 5 | 88,896 | 1,939 | 128 (109 to 391) |

[skill-test.json](skill-test.json) has each run. [skill-test](skill-test) has the prompts,
the skills and the scripts.

What explains the difference:

- With prose, the model wrote new scripts in each run of task 1. A smaller model or a harder
  rule could get this wrong. None did here. Task 2 needs only three commands, so prose is
  cheap there.
- With suco, the model searched the tools first. The answer to that search was 10 to 29 KB
  of contracts, and the result of `check-port-parity` was 17 KB. The model then read more
  files to learn what "dropped" means, which the skill with the script says in one line. A
  shorter result and a better description would close part of this gap.
- OpenCode loads the contract of a tool only when the model searches for it, so the first step
  costs about the same for all three. In an agent that loads each MCP tool at the start, the
  31 KB of contracts would be in each session. Nobody measured that.
- All three respected the build lock. The prose skill got this right in each run too.

**The test was repeated** by the suco lead with suco 8b258cc, the same prompts and the same model. The
prose skill was not repeated. Each run was correct.

| Medians | Runs | Tool calls | Tokens | Seconds |
| --- | --- | --- | --- | --- |
| Missing tests: skill with a script | 2 | 2.5 | 42,178 | 11.7 |
| Missing tests: suco | 5 | 6 | 142,021 | 22.6 |
| The checks: skill with a script | 3 | 3 | 42,914 | 21.5 |
| The checks: suco | 3 | 5 | 78,340 | 26.0 |

So the finding stays: suco used 3.4 and 1.8 times the tokens of the script. In the first test it was
4.3 and 2.9 times. The runs vary: the cheapest run of suco for the first task had 65,161 tokens, and
the most expensive one 174,552. [skill-test-2.json](skill-test-2.json) has each run.

What the test does not show:

- The scripts are not free of errors. My first script missed 10 of the 724 Rust tests of
  `host/app`, because it did not know `pub(super) fn`. The ability had them. My first
  `gate.sh` hid the real error when `check` was refused, and `blood-gate` showed it. Care
  and tests made the difference, not the tool: the abilities have ten tests, and the
  scripts had none.
- The four abilities and their shared code have 1,717 lines. `map-rust-crate` and
  `port-status` do more than the two scripts.
- It has no task that runs often or keeps state. The next section has one that crosses
  repositories.

## One function in two repositories

The case that suco should be made for. One small function was used from two repositories, and then its
rule changed. There were two valid runs for each set-up, one in each repository, all correct.
[docs/suco.md](../suco.md#the-plugin-in-opencode) has the details.

| Set-up | To install | Tokens, mean | After the rule changed |
| --- | --- | --- | --- |
| A script copied into both | 2 files in each repository | 40,923 | Right where somebody edited it, **wrong in the other without a message** |
| A skill with the script in the home folder | 2 files, one time | 41,065 | Right in both at once |
| suco | The plugin, 2 files, `suco add` | 38,543 | Right in both, after a commit, `suco add` and a reload |

- Suco is clearly better than copies, and it used 6% fewer tokens here, because this function has a short
  contract.
- **The skill in the home folder did as well with less work.** It has one copy too, and a change works
  at once.
- **Not tested**: several people, or several computers. A home folder does not solve that, and `suco add`
  from a Git repository could. So can a Git repository with skills.

## The plugin and its cost

Tested in a sandbox with OpenCode 2.3.0 and 2.6.7.

- **It works on both versions**, and adding or removing it did not stop running work.
- **Cost of each session**: 1,938 tokens with OpenCode 2.3.0 and 364 with 2.6.7, before an agent uses
  it. The skill adds 1,226 when an agent loads it. One search for a tool added 8,352 in one run.
- **A project that is open keeps the old version** after a change of suco or an ability, until
  `opencode reload`. Nothing says so, and a reload drops an open question.
- Each open project runs one process with 29 to 52 MB of its own memory. The compiled copy has 171 MB.

## Do agents find an ability by themselves?

Mostly not, with the text that suco has now. The prompts of the test above say "look first for a skill
or a tool", so that test does not answer this question. The suco lead asked it apart, and
[docs/suco.md](../suco.md#do-agents-find-them) has the method and the texts.

**The sample is small**: one small model, one answer for each request, and only the text of the
skills and the request, without the tools. It shows a direction and not a rate.

| | Description now | Proposed description |
| --- | --- | --- |
| Five tasks that an ability of this port does | 1 of 5 chose suco | 5 of 5 |
| Three other tasks of several steps | 3 of 3 | 2 of 3 |
| Two tasks where suco is wrong | 0 of 2 | 0 of 2 |

With the present text, the model did not choose suco for a merge, a parity check or a comparison. The
proposed text was written before the three other tasks were chosen, and it is not in suco yet.

Two lines in `AGENTS.md` helped where the plugin is not installed: 12 of 13 plans looked for an
ability with them, and 0 of 8 without. With the instructions of the plugin it was 5 of 5 with the
lines and 4 of 5 without.

## The alternatives

The question named Alchemy and Swamp. I am sure of both:

- **[Alchemy](https://alchemy.run/what-is-alchemy)** is the TypeScript framework of
  `alchemy-run`. It declares cloud resources and the code that runs on them. Suco 1de2fb1
  used its `domain` package for the run history, and suco 0.3.0 can offer an ability to an
  Alchemy program.
- **[Swamp](https://swamp-club.com/what-is-swamp)** is the automation tool of Elder Swamp
  Club, Inc. It [replaces System Initiative](https://www.thoughtworks.com/radar/tools/swamp).
  An agent writes typed behaviors and YAML workflows with it.

Nobody installed either for this page. Those columns come from public documents, read on
25 December 2026.

| | Skill, prose only | Skill with a script | Scripts or a task runner | Alchemy | Swamp | suco |
| --- | --- | --- | --- | --- | --- | --- |
| **Typed input, output and errors** | None | What the script checks | What the script checks | Yes, TypeScript and Effect | Input and output have Zod schemas. Unknown input is refused | Yes, Effect Schema for all three. Unknown input is accepted |
| **Same result each time** | Not certain. The model wrote new scripts in each run. The answers were the same | Yes | Yes | Yes. A plan compares the program with the stored state | Yes. A workflow runs the same steps | Yes |
| **How agents find it** | Its description is always in context | Its description is always in context | Only if a document names it | Documents and the skills in its repository. No list of tools | Instruction files, skills and a search command | A skill, and a tool for each ability. In a small test, its text was chosen for 1 of 5 tasks |
| **Composition** | In words | In the script | In the script | Typed resources and layers | Workflows with parallel jobs, joined by data | An ability calls others, with checked errors |
| **Run history** | None | None | None, or that of CI | The state of the last deployment | Each run, with versioned data | Name, start and result. Input and output only if the ability asks |
| **State** | None | Your own files | Your own files | A state store | A data store with versions and lifetimes | For each ability and project, in SQLite |
| **Safety and trust** | The rules of the agent. It can ignore a prose rule | The rules of the agent | The rules of the agent | A plan to approve before a change | A list of trusted publishers, vaults and approval steps. Extensions run with your rights | Abilities run with your rights. An ability can be marked as one that destroys, so that the agent asks first. Project abilities need trust, now in 0.3.0 |
| **Set-up** | One file | One folder | None | A package and a cloud account | An installer and an account | Bun, the program and a plugin |
| **Context cost** | About 9,611 tokens at the first step of the test. 293,735 for the parity task | About 9,609 at the first step. 34,840 for the task | The line that names it | Not measured | Not measured | About 9,885 at the first step. 149,583 for the task. All contracts have 31 KB. As a plugin, 364 to 1,938 for each session |
| **Works across agents** | Each agent that reads skills | Each agent that reads skills and has a shell | Each agent with a shell | Each agent that writes TypeScript | Claude Code, Codex, Cursor, OpenCode, Kiro and more | Claude Code, Codex, OpenCode, and others over MCP. Only OpenCode tested, 2.3.0 and 2.6.7 |
| **Sharing** | Copy the folder, or a plugin | Copy the folder, or a plugin. In the home folder, one copy serves all repositories of a person | The repository | Packages on npm | A public registry. Private extensions need a paid plan | `suco add` from a Git repository |
| **Tests** | None | As for any script. Ours had none, and one had a mistake | As for any script | A test harness that deploys to a real cloud by default | Smoke tests and a quality score for extensions | Tests run through suco. Ours need a checkout of suco |
| **Cost and licence** | Free. Your own text | Free. Your own code | Free. Your own code | Free, under Apache-2.0. You pay the cloud | The source is AGPL-3.0. The official program needs an account. Its licence is free for personal projects and paid for teams: 9 USD for each user and month on a yearly plan, or 15 USD for 11 to 30 users | Free, under Apache-2.0 since 0.1.0. The version of the port, 1de2fb1, says MIT and has no licence file |
| **Lock-in** | None | None | None | The program is TypeScript with Effect. The resources stay in your cloud | Definitions are files in your repository. The official program stops without a valid account | Abilities are TypeScript for suco and Effect. The logic can move to a script |

Sources for the two products that nobody installed:

- Alchemy: [What is Alchemy?](https://alchemy.run/what-is-alchemy), [Actions](https://alchemy.run/infrastructure-as-code/action), [Testing](https://alchemy.run/testing), [State store](https://alchemy.run/state-store), [Licence](https://github.com/alchemy-run/alchemy/blob/main/LICENSE).
- Swamp: [How Swamp works](https://swamp-club.com/manual/explanation/how-swamp-works), [AI agent integration](https://swamp-club.com/manual/explanation/ai-agent-integration), [Behavior definitions](https://swamp-club.com/manual/reference/behavior-definitions), [Extension trust](https://swamp-club.com/manual/explanation/extension-trust), [Pricing](https://swamp-club.com/pricing), [Account requirement](https://swamp-club.com/manual/reference/swamp-account-requirement), [Open source FAQ](https://github.com/swamp-club/swamp/blob/main/OSS-FAQ.md).

### What Swamp costs

You thought that Swamp needs a paid subscription. That is right for work with a team and
wrong for personal projects:

| | |
| --- | --- |
| Free | The Personal plan, "for personal projects", with each feature. Each plan starts with 30 days free |
| Open source | The source, under [AGPL-3.0 only](https://github.com/swamp-club/swamp/blob/main/LICENSE), with an exception for your own extensions. You may build your own version. Then you must remove their trademarks and [may not use their services](https://github.com/swamp-club/swamp/blob/main/OSS-FAQ.md), such as the extension registry |
| Paid | Use at work: [9 USD](https://swamp-club.com/pricing) for each user and month for 1 to 10 users, and 15 USD for 11 to 30, on a yearly plan. A person who only uses a program that relies on Swamp counts as a user |
| Not obvious | [Each command needs an account](https://swamp-club.com/manual/reference/swamp-account-requirement), also with local data only. It works offline for up to 14 days after a check |

Alchemy is free, under Apache-2.0. You pay the cloud provider.

## Is there a niche?

Yes, but a narrow one, and this port does not prove it.

- **Alchemy is not a competitor.** It deploys and connects cloud resources. Use it for that.
  Suco can run inside it.
- **Swamp is the close competitor, and it does more**: workflows with parallel jobs and
  approval, versioned data from each run, vaults, a registry and a server for teams. It
  refuses unknown input, which suco does not. If those matter and 9 USD a month is fine,
  Swamp is the stronger product today.
- **What is left for suco** is the small case: typed functions, on your computer, free for
  company work, with no account and a permissive licence. A skill with a script covers most
  of that case, also for several repositories if it is in the home folder.

| Use | When |
| --- | --- |
| Prose skill | Judgement, style or rules, or a task that you do once |
| Skill with a script | A repeated task in one repository. **Start here** |
| The same skill in the home folder | The task comes up in several of your repositories |
| Task runner | The task is one command, and people run it too |
| suco | A wrong step is costly, you need the history of runs, or several people need the same function (not tested) |
| Swamp | Operations that need approval, schedules, shared state or an audit trail, and a paid account is fine |
| Alchemy | Cloud resources and the code on them |

Do not move a script to suco only because a second repository needs it. First put the skill into the
home folder.

## What would change this

1. **Refuse unknown fields.** It is the cheapest fix, and the promise of suco is a checked
   input. `land-pr` has no default for its mode only because of this defect.
2. **Return less.** A summary first, and the full lists on request.
3. **Say what the result does not prove.** `port-status` could say `names-match` in place of
   `complete`.
4. **Show a wait.** A message on stderr while an ability waits for a lock or for CI.
5. **Change the description of the skill**, so that agents look for an ability for more tasks.

Several gaps that `docs/suco.md` found in 1de2fb1 are closed in 0.3.0, by its README:
abilities in the repository of a project, code shared between abilities, a helper to run
commands, and a package on npm. I tested that the four abilities of this port load in 0.3.0
without a change. I did not test the other parts.

## Not known yet

- How often agents choose suco in real sessions with the plugin installed. The test above has one
  answer for each request, and the port ran without the plugin.
- Whether `land-pr` is better than a script or a merge queue. Nobody compared them.
- Whether suco pays off between several people or computers.
- What the changes after 8b258cc do.
