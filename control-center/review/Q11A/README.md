# Q11A • First-meeting routing rehearsal

13 December 2026. This is an offline decision function for EDGE-FOOTBALL-BIBLE-002 and CC-FOOTBALL-BIBLE-002. It does not enable live publication. See the [approved routing questions](https://chatgpt.com/library?file_id=libfile_da4768f79a588191a5602b64ce510343&account_id=personal).

Run `node test.cjs` in this folder. No provider access or dependencies are required. The input examples are synthetic.

Invoke q11aRoute(fixture, stage, nowMilliseconds, verifiedReceipt) only with trusted Scout data and the existing fixture clock. The example scout-pair-review-v1 schema is a proposed interface. It is not proof that a receipt has been independently verified. A trusted adapter must check provenance, squad category, format, bounds and first-seen timestamps. Do not accept a client assertion of verification. Only pass a receipt after reconciling identity conflicts. The caller must enforce the approved cutoff and protect sealed outcomes before using the route.

- PRIVATE and CLOSED leave customer evidence untouched.
- PENDING needs an identity or schedule check.
- Q11 means at least one qualifying meeting is established.
- Q11A with HISTORY_UNKNOWN requires evidence follow-up. Never claim a first meeting from a gap.
- FIRST_IN_SCOPE and FIRST_COMPETITIVE_IN_SCOPE require a successful complete scope and no unresolved gaps.

Before live release, verify the receipt adapter and persist the reason, receipt reference, scope, version, fixture revision and check time. Re-evaluate on new evidence or schedule change before lock. Require outcome-specific checks and the approved independent model. No change to saved scores or to model weights is included.

## Evidence and remaining gates

Scout main 6933ade and Edge main b50f7a0 record the rule. Scout dual activation rejected SCC-002 still listed under blocked_by, although SCC-002 is DONE. Resolve it through dependency reconciliation. The parent is broader than Q11A. Do not activate unrelated news work. Edge's SEM-GOV-001D-UI2 evidence covers mock fixtures only. Live integration remains blocked.

Offline snapshot originally published at 2026-12-13 16:00:38 UTC. First run on 6,789 archived rows with unchanged fixture data. This is a routing check, not a historical prediction replay or current live count. No provider payload or credentials included.

26 tests passed. 6,101 preserved, 2 private, 659 awaiting fixture checks, 27 unresolved histories. No verified Q11 or scoped zero was observed in this snapshot.
