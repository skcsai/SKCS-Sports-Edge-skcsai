# DATA-CTX-009 — API-SPORTS Standings Catalogue — Closeout

**Status:** DONE  
**Startable:** false  
**Closed:** 2026-11-21  
**Plan ID:** `b30364c35cef5916863271fc0e550a9b74af8e78e3f9e31cbae64af420a82626`

## Closure result

DATA-CTX-009 is closed with all **5,611** supported Standings requests accounted for.

- **5,610** requests have valid completion manifests.
- **1** request, index **647** (`league-94-season-2022`), is preserved as a governed unresolved no-retry exception.
- Accounting completion: **100%**.
- Provider-data completion: **99.9822%**.
- The governed exception made **0** new provider calls and fabricated **0** provider data.
- Archived raw recovery for indexes **2123, 2124, 2125, 3523** required **0** new provider calls.
- Gap indexes **2126–2259** were completed with **134** provider calls and **0** provider errors.

## Governed exception

Index 647 has a duplicate-prevention claim timestamped `2026-11-20T14:04:54.574Z`, but no archived raw payload, normalized payload, or completion manifest. Historical execution evidence cannot prove whether that specific provider call occurred. Automatic retry is therefore prohibited under the no-duplicate-call safeguard.

The request is accounted as `ACCOUNTED_AS_GOVERNED_UNRESOLVED_EXCEPTION`; no provider response is invented or inferred.

## Azure evidence

Closure manifest:

`FootballContext/v1/football/catalogues/api-sports/standings/backfill-v1/plans/b30364c35cef5916863271fc0e550a9b74af8e78e3f9e31cbae64af420a82626/closure/manifest.json`

Governed exception:

`FootballContext/v1/football/catalogues/api-sports/standings/backfill-v1/plans/b30364c35cef5916863271fc0e550a9b74af8e78e3f9e31cbae64af420a82626/closure/governed-exceptions/index-000647.json`

Closure evidence was created and verified by the DATA-CTX-009 closure execution with **0 provider calls**.

## Repair policy preserved

- Provider request parameters must match the request.
- Positive mismatched provider league IDs fail closed.
- Null/zero unresolved provider identities are preserved and flagged.
- Valid provider season-label mismatches are preserved and flagged.
- Provider row fields are not rewritten.
- No duplicate provider call is permitted when prior-call safety cannot be proven.

## Daily API-Sports quota governance

- API-Sports entitlement: **75,000/day**
- Normal 5-minute Scout allocation: **12,000/day**
- Active DATA-CTX allocation: **60,000/day**
- Protected global reserve: **3,000/day**
- Worker pacing: **1.5 seconds**
- Reserve boundary: **50 minutes**

## Definition of Done

DATA-CTX-009 is complete because every supported plan request is either backed by a valid completion manifest or explicitly accounted for by immutable governed exception evidence. The project must not be restarted automatically.

The next DATA-CTX mini-project is separate work and requires its own governed start.
