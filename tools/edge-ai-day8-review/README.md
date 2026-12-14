# Edge AI Day 8 correction workflow — private candidate

Authority: Edge `EDGE-FOOTBALL-BIBLE-002`, Scout `CC-FOOTBALL-BIBLE-002`.
This branch is an evaluation checkpoint, not a production deployment or permission to train.

- **Scout:** collect and validate permitted evidence; retain fixture identity, source, timestamp, and disagreement. Receive an exact evidence request when Edge cannot answer a question. An automatic request/reply loop is separate and is not verified here.
- **Edge:** owns the authoritative fixture fields and all publication decisions. For the opening story, saved kickoff, venue status and evidence warnings are rendered independently of the model. On disputed kickoff, suppress the time and explain why. An assumed usual ground is never a confirmed fixture venue.
- **Model:** turns verified evidence into readable explanation. It does not learn automatically, discover a missing fact by inference, choose a market or publish a Day 8 outcome. V1 rejects unverified free text and falls back to checked context.
- **Corrections:** store the case ID, observed mistake, authoritative input, required visible result, and test evidence. A reusable correction becomes a regression test. Keep reviewed examples versioned and a separate held-out evaluation set. Do not upload corrections for fine-tuning, enable production, or change forecasts, market probabilities, grades, Azure schedules, billing or credentials.
- **Budget:** private GPT‑4.1 mini pilot only, hard maximum $1; actual 20 responses, 5,379 input and 1,481 output tokens, estimated $0.0045212 at verified Azure rates. Future proposal $9.67/day and $300/month require application-side checks before activation; no quota or spending increase here.
- **Proof:** original 20-fixture replay preserved 18 recorded kickoff times and left 2 disputed times blank. The three minimized cases in this branch are replayable without Azure OpenAI or API Sports calls. No customer-facing AI stories shipped.

Run `node --test tools/edge-ai-day8-review/edge-day8-guard.test.cjs`.
