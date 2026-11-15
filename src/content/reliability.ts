import type { Task } from '../types'

export const reliability: Task[] = [
  {
    id: 'rel-slo',
    track: 'reliability',
    mode: 'explain',
    level: 1,
    minutes: 20,
    title: 'What does "reliable enough" mean?',
    prompt: `Your team runs the checkout API. Management asks for "100% uptime". Engineers are paged several times a week for CPU alerts that turn out not to matter.

Explain how you would define reliability for this service using SLIs, SLOs and an error budget. Give concrete example numbers, say where you would measure, and explain how this changes both the paging and the conversation with management.`,
    rubric: [
      'SLI: a measured ratio of good events to all events from the user\'s point of view, for example the share of checkout requests that succeed, and the share served faster than a threshold.',
      'SLO: a target for that ratio over a window, with the arithmetic: 99.9% over 30 days allows about 43 minutes of full outage, or one failed request in a thousand.',
      'Measures where the user\'s experience is visible (load balancer or client), not only inside the service, and uses latency percentiles rather than averages.',
      'Error budget: the allowed unreliability is something to spend on releases and risk; when it is exhausted, priorities shift to reliability work. It turns "how reliable" into an agreed number.',
      'Answers "100%": it is unattainable and not worth its cost, users cannot perceive it behind their own networks, and dependencies cap what is achievable.',
      'Alerting: page on the rate at which the budget is burning (symptoms users feel), not on causes such as CPU; slow burns become tickets.',
    ],
    reference: `**SLI.** Pick what the customer experiences and express it as good/total.
- Availability: checkout requests answered without a 5xx / all checkout requests.
- Latency: checkout requests answered within 800 ms / all checkout requests.

Measure at the load balancer, or better from the client, since the server cannot count requests that never reached it. Use percentiles: an average hides the 2% of users waiting eight seconds.

**SLO.** A target and a window: 99.9% of checkout requests succeed, over a rolling 30 days; 99% complete within 800 ms. 99.9% of 30 days is 43 minutes of total downtime, or equivalently 0.1% of requests. 99.99% would be 4.3 minutes: no human response fits in that, so it implies fully automated failover everywhere and a different budget.

**"100%".** Each extra nine costs roughly ten times more and buys less: the user's phone and network are around 99%, so they cannot tell 99.99 from 100. And your SLO cannot exceed that of the payment provider you depend on synchronously.

**Error budget.** 100% minus the SLO is an allowance. With budget left, ship; a risky migration is a legitimate way to spend it. When it is gone, the agreed policy applies: freeze risky releases, do the reliability work. This gives management a dial with a price instead of a slogan, and gives engineers permission to take measured risk.

**Alerting.** Page when the budget is burning fast enough to matter: for example, 2% of the monthly budget gone in an hour (a burn rate of ~14×) pages immediately; 10% in three days opens a ticket. High CPU is a cause, sometimes of nothing; keep it on a dashboard. Fewer, truer pages.

**Also.** An SLO is an internal target; an SLA is a contract with penalties and should be looser.`,
  },
  {
    id: 'rel-schema-change',
    track: 'reliability',
    mode: 'decide',
    level: 1,
    minutes: 20,
    title: 'Rename a column without anyone noticing',
    prompt: `The users table has a column called "name" that must become "full_name". The table has 80 million rows and takes writes constantly. The service runs 30 instances, deployed by rolling update over about ten minutes, and you must be able to roll back any deploy.

A single "ALTER TABLE ... RENAME COLUMN" plus a code change is the obvious way. Explain why that causes an outage, and write out the sequence you would follow instead.`,
    rubric: [
      'Explains the failure: during a rolling deploy old and new code run side by side, so whichever name the column has, one version is querying a column that does not exist; rollback has the same problem.',
      'States the governing rule: every schema change must be compatible with both the previous and the next version of the code, so database changes and code changes are deployed separately.',
      'Lays out expand and contract: add the new column; write to both; backfill; switch reads to the new column; stop writing the old; drop the old column.',
      'Backfills safely: in small batches with pauses, not one giant UPDATE that holds locks, bloats the log and stalls replication.',
      'Knows that DDL itself can block: even a fast ALTER needs a brief exclusive lock and will queue behind long transactions while blocking everything behind it, so uses a lock timeout and retries.',
      'Keeps rollback possible at each step and puts the irreversible step (dropping the column) last, after a period of confidence.',
    ],
    reference: `**Why the obvious way breaks.** For ten minutes, instances running old code (SELECT name) and new code (SELECT full_name) coexist. Rename before the deploy and old code fails; rename after and new code fails; rename in the middle and both fail for a while. A rollback an hour later breaks again.

**The rule.** Never deploy a schema change that the currently running code cannot live with, or code that the current schema cannot serve. Database and application move in alternating, individually reversible steps.

**Expand and contract.**
1. **Expand.** ALTER TABLE users ADD COLUMN full_name (nullable, no default rewrite). Old code ignores it.
2. **Dual write.** Deploy code that writes both columns and still reads name. (Or a trigger that copies name to full_name.)
3. **Backfill.** Copy name → full_name for existing rows in batches of a few thousand by primary key range, with a short sleep, watching replication lag. One 80-million-row UPDATE would hold row locks for minutes, generate enormous WAL and lag every replica.
4. **Verify** the two columns agree everywhere.
5. **Switch reads.** Deploy code that reads full_name, still writes both. Rolling back to the step-2 code is safe since name is still maintained.
6. **Stop writing the old column.** Deploy. Wait days.
7. **Contract.** Drop name. This is the only irreversible step, so it comes last and late.

**The DDL trap.** Adding a nullable column is instant, but it still needs an ACCESS EXCLUSIVE lock for a moment. If a long-running transaction holds any lock on the table, the ALTER waits, and every query arriving after it queues behind the ALTER. The table is effectively down. Set lock_timeout to a second or two and retry.

**Cost.** Four deploys instead of one, spread over days. That is the price of zero downtime; a feature flag for the read switch can shorten it. Ask whether the rename is worth it at all: mapping the name in the ORM is free.`,
  },
  {
    id: 'rel-critique-retries',
    track: 'reliability',
    mode: 'critique',
    level: 2,
    minutes: 20,
    title: 'Review: "added resilience"',
    prompt: `An agent opened this pull request after an incident in which calls to the payment provider intermittently failed. CI is green. Review it.

> **Add resilience to payment calls**

> - Raised the HTTP timeout for the payment provider client from 3s to 60s so slow responses no longer count as failures.
> - Added automatic retries: on any error, the client retries immediately, up to 5 times.
> - Applied the same retry wrapper in the API gateway and in the order service, so that a failure at any layer is retried.
> - Retries cover all payment endpoints, including POST /charge.
> - Added a unit test confirming that a call which fails 4 times and then succeeds returns success.

> This makes payment failures invisible to the user.`,
    rubric: [
      'Retry amplification: five retries at each of three layers multiply, so one failing provider call can become over a hundred attempts, turning a partial outage into a self-inflicted flood.',
      'No backoff or jitter: immediate retries hit a struggling dependency at its worst moment and in synchronised waves; needs exponential backoff with jitter and a cap.',
      'Retrying POST /charge without an idempotency key can charge the customer more than once, especially after a timeout where the first attempt may have succeeded.',
      'Retrying on any error: client errors such as a declined card or a validation failure will never succeed on retry; only retry what is transient (timeouts, connection errors, 503, 429 respecting Retry-After).',
      'The 60 second timeout ties up threads and connections on every slow call, exceeds what callers upstream will wait, and converts slowness into resource exhaustion; needs a deadline budget propagated through the layers.',
      'Names what is missing: retries at one layer only, a retry budget or circuit breaker, and observability, since making failures invisible also hides the next incident; notes the test proves the loop works, not that the behaviour is safe.',
    ],
    reference: `**Request changes.** Each bullet makes an outage worse, and one of them moves money.

**1. Double charges.** POST /charge is not idempotent. The most common failure is a timeout, where you do not know whether the charge went through. Retrying charges again. Retries on this endpoint are only acceptable with an idempotency key the provider honours.

**2. Amplification.** Gateway × order service × client = up to 6 × 6 × 6 = 216 attempts for one user action (5 retries is 6 tries per layer). When the provider is degraded, you multiply its load by two orders of magnitude at exactly the wrong time. Retry at one layer, the one closest to the failure, and let the others fail fast.

**3. Immediate retries.** No delay means the retries arrive during the same blip, and all clients retry in step. Exponential backoff with full jitter, a small maximum (2 to 3 attempts), and a retry budget (for example, retries may add at most 10% to request volume).

**4. "Any error".** A 402 card declined, a 400, a 401 will fail identically five more times. Retry only timeouts, connection failures, 502/503/504 and 429 (honouring Retry-After).

**5. The 60 s timeout.** The user's browser, the gateway and the load balancer gave up long before. Meanwhile each stuck call holds a connection and a worker; a slow provider now exhausts your pools and takes down endpoints unrelated to payments. Keep the timeout tight, set from the provider's p99, and pass a deadline down so inner layers do not work on requests the caller has abandoned. With retries, total time is attempts × timeout: up to six minutes here.

**6. Invisible is not the goal.** Without metrics on retry counts and a circuit breaker to stop calling a dead dependency, you have removed the signal. And the test asserts the retry loop loops; it says nothing about any of the above.`,
  },
  {
    id: 'rel-multi-region',
    track: 'reliability',
    mode: 'design',
    level: 3,
    minutes: 35,
    title: 'Surviving the loss of a region',
    prompt: `Your product runs in one cloud region: stateless services, a Postgres primary with replicas, a cache, a queue. After a regional outage took you down for five hours, the board wants "multi-region".

Design the approach. Start by turning the request into requirements, then compare active-passive and active-active for your data tier, and describe how failover happens and how you know it works.`,
    rubric: [
      'Starts with recovery objectives: how long an outage is tolerable (RTO) and how much data loss is tolerable (RPO), since these decide the architecture and the cost.',
      'Replication trade-off: asynchronous cross-region replication means losing the most recent writes on failover; synchronous replication removes that at the price of write latency and dependence on the other region.',
      'Active-passive: a warm standby region with a replica database; simpler, but failover is an event that must be triggered, the standby must be provably ready, and capacity must exist to take full load.',
      'Active-active: both regions serve traffic, which forces a decision about writes: a single write region, data partitioned by home region, or multi-writer with conflict resolution; explains why the last is hard.',
      'Failover mechanics: how traffic moves (DNS, global load balancer, anycast), who decides, how the old primary is fenced off to avoid split brain, and how you fail back.',
      'Proving it: regular failover exercises, the standby taking real traffic, and attention to hidden single-region dependencies (queues, caches, secrets, CI, third parties).',
    ],
    reference: `**Requirements first.** "Multi-region" is a solution. Ask: after losing a region, how soon must we be serving (RTO), and how many seconds of acknowledged writes may we lose (RPO)? RTO of an hour and RPO of a minute is a warm standby. RTO of seconds and RPO of zero is a different, far more expensive system. Also: is the goal disaster recovery, or latency for distant users? They lead to different designs.

**Data replication.**
- **Asynchronous** to the second region: no cost to write latency, but on failover the last moments of writes are gone (RPO = replication lag), and the application must tolerate that (payments may need reconciliation).
- **Synchronous:** RPO zero, every commit pays a cross-region round trip (tens of ms), and if the link or the other region is down you must choose between blocking writes and silently degrading to async.

**Active-passive.** Region B has a streaming replica, the services deployed and scaled low or to zero, and infrastructure defined in code. On failover: stop writes in A if reachable, promote B's database, scale up, shift traffic. Weaknesses: the standby rots unless exercised; scale-up takes time and depends on capacity being available during a regional event when everyone else wants it too.

**Active-active.** Both regions serve users. Reads are easy. Writes need one of:
- one write region, the other forwards writes (failover still needed for writes);
- each user or tenant has a home region that owns their writes (clean, if data partitions that way);
- true multi-writer with conflict resolution, or a consensus-based database spanning three regions. Powerful; pays in latency and complexity.

Either way, each region must be able to carry 100% alone.

**Failover.** Health-checked global routing (DNS with short TTLs, or anycast/global LB). Prefer a human-approved, fully scripted failover to an automatic one: false positives cause split brain. The old primary must be fenced before promotion, or two primaries diverge. Plan the fail-back and the reconciliation of lost writes.

**Proof.** Fail over on a schedule, in production. Find the hidden dependencies: the queue, the cache warm-up, secrets, the deploy pipeline, the identity provider, DNS itself. An untested standby is a hope.`,
  },
  {
    id: 'rel-metastable',
    track: 'reliability',
    mode: 'diagnose',
    level: 3,
    minutes: 25,
    title: 'The outage that outlived its cause',
    prompt: `At 14:02 the database had a 40-second slowdown caused by a bad query. It was killed at 14:03 and the database has been healthy since.

It is now 14:25 and the service is still down:

- Application CPU is at 100% on every instance. Request queues are full.
- Nearly every request ends in a timeout after 10 seconds. Success rate is under 5%.
- Incoming request rate is three times normal, though the number of active users is normal.
- Autoscaling has added instances; each new one goes to 100% within a minute.
- Restarting a single instance does not help.

Explain why the service has not recovered even though the trigger is gone. Then say what you would do right now, and what you would change afterwards.`,
    rubric: [
      'Identifies a self-sustaining overload (a metastable failure): the trigger pushed the system into a state where a feedback loop keeps it overloaded, so removing the trigger does not restore it.',
      'Explains the loop: slow responses cause timeouts, timeouts cause client and intermediary retries (the tripled request rate), retries add load, load causes more slowness.',
      'Explains zero goodput: requests wait in queues longer than the client timeout, so servers spend all their capacity on work whose callers have already given up.',
      'Immediate action breaks the loop by reducing load below capacity: shed or rate-limit traffic at the edge, disable retries, then readmit traffic gradually; explains why adding instances or restarting one does not.',
      'Prevention on the server side: bounded queues, load shedding and concurrency limits, deadline propagation so abandoned work is dropped, serving newest requests first under overload.',
      'Prevention on the client side: capped retries with exponential backoff and jitter, retry budgets, circuit breakers; and testing overload behaviour before it happens.',
    ],
    reference: `**What this is.** A metastable failure. The database blip was the trigger; what sustains the outage is a feedback loop that the system cannot leave unaided.

**The loop.** During the 40 seconds, requests piled up. Clients (browsers, mobile apps, the gateway, upstream services) hit their timeouts and retried. Now the request rate is 3× normal with the same number of users: two thirds of the load is retries. The service at 100% CPU answers slowly, so more requests time out, so more retries arrive. The database being healthy again is irrelevant; the bottleneck has moved.

**Why almost nothing succeeds.** Queues are long. A request waits, say, 12 seconds to be picked up; its caller gave up at 10 and has already sent a retry. The server then does the full work for nobody. Capacity is entirely consumed by dead requests: throughput is high, goodput is near zero.

**Why scaling and restarts fail.** A new or restarted instance immediately receives its share of 3× load plus the backlog, with cold caches and empty connection pools, and saturates. You would need to add 3× capacity at once, and that likely overloads the database next.

**Right now.**
1. Cut admitted load well below capacity: rate limit or shed at the load balancer or gateway (return fast 503s), or temporarily block a share of traffic.
2. Stop the amplification: turn off retries where you control them.
3. Let queues drain (or restart everything at once to drop them), confirm success rate recovers.
4. Readmit traffic in steps: 25%, 50%, 100%.

**Afterwards.**
- Servers: bounded queues; reject when full instead of queueing; concurrency limits; propagate deadlines and drop requests whose deadline has passed before doing work; under overload serve newest first.
- Clients: at most a couple of retries, exponential backoff with jitter, a retry budget, circuit breakers.
- Timeouts shorter at each layer going inward, so inner work is not orphaned.
- Load-test past saturation and check the service degrades and recovers by itself. Keep a tested load-shedding switch ready.`,
  },
]
