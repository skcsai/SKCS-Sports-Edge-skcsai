# Day 8 Scout-to-Edge handover candidate

Scope: the 13 already registered Day 8 Bible v2 checks. This module is not an
Azure adapter, a public release, a scheduler, model training, or forecast logic.

1. Edge must supply a verified venue-local Day 8 fixture and revision. Use
   `requestsFor` to submit unresolved checks to a **private durable queue**.
   Upsert by key; repeated checks do not generate duplicate requests. Do not
   recycle keys after a fixture revision or cohort change.
2. Scout calls `scoutReply` with an archive-only reader for the approved lookup
   type. Store receipt IDs or explicit unresolved reasons. No paid API Sports
   client is part of this contract. Use the existing approved jobs and access.
3. Edge calls `modelPacket` with a separate verified-receipt reader. Every
   accepted fact must match the fixture, revision, question and evidence cutoff.
   The model packet is versioned and only includes approved facts as evidence.
   Model output is private; existing deterministic display stays authoritative
   until output validation and approval.
4. Use `nextLane` after deduplication and persistent claims. Start two-at-a-time
   deep research as soon as the first pass finishes, with the last four hours
   available as a buffer, not a mandatory wait. Preserve unresolved items and
   reasons at rollover. Do not silently backdate or treat missing data as zero.

Remaining integration: bind the live Day 8 check rows to this schema; bind the
authenticated archive receipt reader and durable queue in the existing Azure
runtime; verify a real reply and dated story readback; record runtime proof in
both Control Centers under their normal procedures. No private model invocation
or software budget change is performed by this candidate.

Test: `node --test handoff.test.cjs`.
