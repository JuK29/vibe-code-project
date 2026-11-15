import type { Task } from '../types'

export const distributed: Task[] = [
  {
    id: 'dist-replica-lag',
    track: 'distributed',
    mode: 'diagnose',
    level: 1,
    minutes: 20,
    title: 'The profile that un-saves itself',
    prompt: `Users report: "I change my display name, hit save, the page reloads and shows my **old** name. If I refresh again, the new name is there."

It happens to a minority of saves, more often during busy hours. The save endpoint returns 200 every time. The service uses a primary database with two read replicas behind a read/write splitting proxy.

Explain what is happening, name the guarantee being violated, and give the options for fixing it with their costs.`,
    rubric: [
      'Identifies asynchronous replication lag: the write commits on the primary, and the follow-up read is routed to a replica that has not applied it yet.',
      'Explains the load correlation: replicas fall further behind when write volume or replica load is high, widening the window.',
      'Names the guarantee: read-your-writes (read-after-write) consistency; ideally also monotonic reads, since two refreshes hitting different replicas can go backwards in time.',
      'Fix by routing: send a user\'s reads to the primary for a short period after they write, or always for data they own, and names the cost (more primary load, a heuristic time window).',
      'Fix by tracking position: return the write\'s log position to the client or session and have reads wait for or choose a replica that has caught up to it.',
      'Considers and rules out or addresses other causes of the same symptom (a stale cache or CDN, the browser showing a cached page), and says how to verify, for example by measuring replica lag or pinning reads.',
    ],
    reference: `**Cause.** Replication to the read replicas is asynchronous. The save commits on the primary and returns 200. The redirect triggers a read within tens of milliseconds, the proxy sends it to a replica, and that replica is still a little behind. A second refresh arrives after it has caught up. Busy hours mean more to replay and more queries competing on replicas, so lag grows from milliseconds to seconds and more saves fall in the window.

**The guarantee.** Read-your-writes: after a client writes, that same client's reads reflect the write. Eventual consistency alone does not promise it. The related one is monotonic reads: with two replicas at different lag, refreshes can show new, then old.

**Options.**
- **Read own data from the primary.** Simple rule: profile pages for the logged-in user read from the primary. Or: after any write, pin that session to the primary for N seconds. Cost: load on the primary, and N is a guess that fails when lag exceeds it.
- **Causal token.** The write returns its log sequence number (LSN/GTID); the session carries it; reads go to a replica that has replayed past it, or wait briefly, or fall back to the primary. Correct by construction, more plumbing.
- **Sticky replica per user** fixes monotonic reads, not read-your-writes.
- **Synchronous replication** removes the lag and charges every write for it; out of proportion here.
- Returning the saved object in the response and rendering that hides the symptom on one page only.

**Verify.** Graph replica lag against complaint times; reproduce by delaying a replica; check there is no cache layer serving the old page.`,
  },
  {
    id: 'dist-cap',
    track: 'distributed',
    mode: 'explain',
    level: 2,
    minutes: 20,
    title: '"We chose CA"',
    prompt: `In a design review a colleague says: "For this database we chose CA from the CAP theorem. We don't need partition tolerance, our network is reliable."

Write the explanation you would give them. Define the three letters precisely, say what the theorem really forces you to choose and when, and give examples of systems on each side. Then say what CAP leaves out.`,
    rubric: [
      'Defines consistency in the CAP sense as linearizability: every read sees the most recent completed write, as if there were one copy. It is not the C in ACID.',
      'Defines availability strictly: every request to a non-failed node gets a non-error response, without guaranteeing it reflects the latest write.',
      'Explains that partitions are not a design choice: networks, switches, GC pauses and overloaded nodes produce them, so a distributed system must tolerate them; "CA" only describes a single node.',
      'States the real choice: during a partition, either refuse some requests to stay consistent (CP) or answer from possibly stale data and reconcile later (AP).',
      'Gives fitting examples: consensus-based stores such as etcd, ZooKeeper or Spanner on the CP side; Dynamo-style stores such as Cassandra or Riak on the AP side; notes that many systems make it tunable per operation.',
      'Points out what CAP omits: the trade-off between latency and consistency when there is no partition (PACELC), and that consistency is a spectrum rather than two points.',
    ],
    reference: `**The letters.**
- **Consistency** means linearizability: once a write completes, every later read from any node returns it. The system behaves as one copy.
- **Availability** means every request received by a node that has not crashed gets a successful response. Not "five nines"; a strict property.
- **Partition tolerance** means the system keeps its promises even when messages between nodes are dropped or delayed indefinitely.

**The theorem.** When a partition occurs, a node that cannot reach the others has two options: answer anyway (possibly stale, possibly accepting a conflicting write), giving up C; or refuse, giving up A. You cannot have both.

**Why "CA" is not on the menu.** You do not get to opt out of partitions. Links fail, a misconfigured firewall drops traffic, a long GC pause looks exactly like a partition to peers. A system that assumes none simply has undefined behaviour when one happens, commonly split-brain and lost writes. A single-node database is "CA" only in the sense that it is not distributed.

**Examples.** etcd, ZooKeeper, Spanner: the minority side stops accepting writes. Cassandra, Riak, DynamoDB's default mode: every side keeps answering, and conflicts are resolved afterwards (last-write-wins, vector clocks, CRDTs). Many offer a dial: quorum reads and writes versus single-replica.

**What CAP leaves out.** It only speaks about behaviour during partitions, which are rare. The everyday trade-off is PACELC's second half: even with a healthy network, stronger consistency costs latency, because a write must reach a quorum before acknowledging. And there is a wide range between linearizable and eventual (snapshot isolation, causal, read-your-writes) that most real decisions live in.`,
  },
  {
    id: 'dist-idempotency',
    track: 'distributed',
    mode: 'design',
    level: 2,
    minutes: 25,
    title: 'Charge the card exactly once',
    prompt: `Your payments API has an endpoint POST /charges. Mobile clients are on bad networks: requests time out and the client cannot tell whether the charge happened, so it retries. Customers are occasionally charged twice.

Design the mechanism that makes retries safe. Cover the API contract, what is stored and when, concurrent duplicates, and the call to the external card processor.`,
    rubric: [
      'Starts from the right framing: exactly-once delivery is not achievable over an unreliable network; the goal is at-least-once requests with idempotent processing, so the effect happens once.',
      'API contract: the client generates a unique idempotency key per logical operation and sends the same key on every retry.',
      'Storage: the key is recorded with a unique constraint, together with the outcome, in the same transaction as the business write, so a key cannot exist without its effect or the reverse.',
      'Concurrency: two requests with the same key arriving at once are resolved by the unique insert (or a lock); the loser waits for or is told about the in-progress request rather than running the charge again.',
      'Replays: a retry of a completed request returns the stored response; a reuse of the key with a different payload is rejected, detected by storing a fingerprint of the request.',
      'External side effect: the call to the card processor carries its own idempotency key derived from yours, and the design says what happens when the server crashes between calling the processor and recording the result.',
    ],
    reference: `**Framing.** The client cannot distinguish "request lost" from "response lost". It must retry, so the server must make a retry harmless.

**Contract.** Header Idempotency-Key: a UUID the client generates once per purchase attempt and reuses for every retry of it. Keys are scoped per customer or API key and kept for a bounded time, say 24 hours to 7 days.

**Processing.**
1. Insert (key, request_hash, status = in_progress) into an idempotency table with a unique constraint on (account, key).
2. If the insert succeeds, you own the operation. If it conflicts: completed → return the stored response; in progress → return 409 (or wait briefly); different request_hash → 422, the client is misusing the key.
3. Create the charge row in pending state, in the same transaction as step 1.
4. Call the card processor, passing an idempotency key derived from yours.
5. In one transaction, store the outcome on the charge and the response on the idempotency row.

**The crash window.** If the server dies after step 4 and before step 5, the row says in_progress forever. A retry or a recovery job must be able to resume: because the processor call is itself idempotent on the derived key, calling it again returns the original result rather than charging again. That is why the downstream key matters; without it your own deduplication cannot save you.

**Also.** Only cache final outcomes; a transient 500 should be retryable under the same key. The unique constraint is the mechanism: a "check then insert" in application code has the very race you are trying to remove.`,
  },
  {
    id: 'dist-clocks',
    track: 'distributed',
    mode: 'explain',
    level: 2,
    minutes: 20,
    title: 'Why not just use timestamps?',
    prompt: `A teammate proposes resolving conflicting writes across three data centres with "last write wins, using the timestamp of each write".

Explain why wall-clock timestamps are a shaky foundation for ordering events across machines, what actually goes wrong, and what the alternatives are. Include at least one that detects concurrent writes rather than silently picking one.`,
    rubric: [
      'Clocks on different machines disagree: drift between synchronisations, NTP error of milliseconds to much worse, and step corrections that can move a clock backwards.',
      'Concrete failure of last-write-wins: a causally later write with a smaller timestamp is silently discarded, and a node with a fast clock wins every conflict until others catch up; this is data loss with no error.',
      'Distinguishes wall-clock time from monotonic clocks and knows the latter are for measuring durations on one machine, not for comparing across machines.',
      'Lamport clocks: a counter incremented on each event and advanced on message receipt gives an order consistent with causality, but cannot tell you whether two events were concurrent.',
      'Vector clocks or version vectors: one counter per node lets the system detect that two writes are concurrent and keep both for resolution (application merge, CRDT).',
      'Mentions a practical alternative: a single authority assigning order (a leader or log offsets), hybrid logical clocks, or bounded-uncertainty clocks with commit wait as in Spanner.',
    ],
    reference: `**What is wrong with wall clocks.** Each machine's quartz drifts, typically tens of parts per million, so seconds per day uncorrected. NTP pulls it back, to within milliseconds on a good day and far worse behind a bad network or a misconfigured server. Corrections can step time backwards. Virtual machines pause. Leap seconds get smeared differently. So two timestamps from two machines can be compared only up to an uncertainty you usually do not know.

**How LWW loses data.** Client writes x=1 via node A (clock 10:00:00.200), then x=2 via node B (clock 10:00:00.150, 50 ms behind). The second, later write has the smaller timestamp. Replicas converge on x=1. No error anywhere; the user's update is gone. A node whose clock runs fast wins every conflict, and a write "from the future" can shadow real updates for a long time.

**Logical time.**
- **Lamport clock:** each node keeps a counter; increment on every event, attach to messages, on receipt set to max(local, received) + 1. If A caused B then L(A) < L(B). The converse does not hold, so it gives a consistent total order but cannot spot concurrency.
- **Version vectors:** a counter per replica. Comparing two vectors tells you whether one write descends from the other or they are concurrent. Concurrent versions are both kept (siblings) and merged by the application or a CRDT. This is the option that refuses to drop data silently.

**In practice.** Avoid the problem by having one place assign order: a leader, or offsets in a partitioned log. Hybrid logical clocks combine physical time with a logical counter so timestamps stay close to real time yet respect causality. Spanner uses clocks with a known error bound and waits out the uncertainty before committing. Use the monotonic clock only for timeouts and durations.`,
  },
  {
    id: 'dist-saga',
    track: 'distributed',
    mode: 'decide',
    level: 2,
    minutes: 25,
    title: 'Booking a trip across three services',
    prompt: `A "book trip" action must reserve a flight (external airline API), reserve a hotel (your own hotel service) and take payment (payment service). Either all three happen or the customer ends up with nothing booked and nothing charged.

Someone suggests a distributed transaction with two-phase commit. Decide how you would actually coordinate this, and write down the consequences.`,
    rubric: [
      'Explains why two-phase commit does not fit: participants must hold locks while prepared, a coordinator failure blocks them, availability becomes the product of all parties, and an external API will not take part in your transaction anyway.',
      'Proposes a saga: a sequence of local transactions, each with a compensating action that semantically undoes it when a later step fails.',
      'Thinks about step order: reversible or cheap-to-cancel steps first, the hardest to undo last; identifies which step is the point of no return.',
      'Requires every step and every compensation to be idempotent and retried until it succeeds, with the saga\'s progress stored durably so it survives a crash.',
      'Chooses between orchestration (a central coordinator drives the steps, easier to follow and monitor) and choreography (services react to each other\'s events, looser coupling but the flow is implicit), with a reason.',
      'Acknowledges the lost isolation: intermediate states are visible to others, so it uses pending or held states, and says what happens when a compensation itself cannot complete.',
    ],
    reference: `**Why not 2PC.** Two-phase commit asks every participant to promise it can commit and then hold that promise, with locks, until the coordinator decides. If the coordinator dies in between, participants are stuck. Every participant must be up for anything to commit. And the airline's API has no "prepare" call. 2PC belongs inside one database or one trusted cluster, not across companies.

**Decision: an orchestrated saga.** A trip-booking orchestrator persists a state machine per booking and drives:
1. Hotel: place a **hold** (expires on its own). Compensation: release hold.
2. Payment: **authorise**, do not capture. Compensation: void authorisation.
3. Flight: book with the airline. This is the pivot: it is the least reliable and the hardest to undo (cancellation fees, or impossible).
4. After the pivot, only forward: capture payment, confirm hotel. These are retried until they succeed; they must not fail for business reasons, which is why the hold and the authorisation were taken first.

**Rules.** Each call carries an idempotency key (the booking ID plus step) so the orchestrator can retry blindly after a crash or timeout. Compensations are idempotent too and retried with backoff; one that keeps failing goes to a human queue, since there is no automatic answer.

**Orchestration over choreography** here because the order matters, there is a pivot, and somebody needs to answer "what state is booking 123 in?". Choreography is fine for loosely related reactions, poor for a strict multi-step flow.

**Consequences.** No isolation: between steps the hotel room is held for a booking that may be rolled back, so held states must be real states that other code understands. The customer sees "confirming your booking" for a few seconds. Timeouts on every step, and held resources that expire by themselves, are what keep abandoned sagas from leaking.`,
  },
  {
    id: 'dist-critique-lock',
    track: 'distributed',
    mode: 'critique',
    level: 3,
    minutes: 20,
    title: 'Review: the distributed lock',
    prompt: `An agent wrote this in a pull request description. The code matches the description and the tests pass. Decide whether you would approve it, and justify every objection.

> **Prevent duplicate invoice processing.** Multiple workers pick up invoices from the queue, so the same invoice could be finalised twice. This PR adds a distributed lock.

> Before processing invoice N the worker runs SET lock:invoice:N 1 NX EX 30 against Redis. If it gets the lock, it calls the tax provider API, writes the final amounts to the database, and sends the invoice. Then it deletes the lock key.

> The 30 second expiry guarantees that a crashed worker cannot hold the lock forever. Processing normally takes about 5 seconds, so 30 seconds gives a generous safety margin.

> With this lock in place, each invoice is guaranteed to be processed by exactly one worker.`,
    rubric: [
      'The lock can expire while its holder is still working (a slow tax API call, a GC or VM pause, a network stall), after which a second worker acquires it and both proceed. A "generous margin" is a probability, not a guarantee.',
      'The unlock is unsafe: deleting the key unconditionally can remove a lock now held by another worker. The lock value must be a unique token and the release must compare and delete atomically.',
      'A lease cannot give mutual exclusion alone because the holder cannot know its lease has expired; correctness needs the protected resource to reject stale holders, via a fencing token or a conditional write.',
      'Redis itself can lose the lock: with asynchronous replication, a failover can promote a replica that never saw the key.',
      'Proposes making the operation safe without the lock: a conditional state transition in the database (update where status is pending), a unique constraint, and idempotency keys on the tax call and the send.',
      'Draws the distinction that decides the review: a lock for efficiency (avoid wasted duplicate work) is fine as written-ish; a lock for correctness, as the last sentence claims, is not, and "exactly once" must be challenged.',
    ],
    reference: `**Verdict: do not approve as a correctness mechanism.** The last sentence claims a guarantee the design cannot give.

**1. Expiry during work.** Worker A takes the lock, then stalls: the tax API takes 40 s, or the process pauses, or the machine is descheduled. The key expires. Worker B takes the lock and processes the invoice. A wakes up and continues: it has no idea its lease is gone. Two invoices sent. Raising the TTL only changes the odds.

**2. Unsafe release.** In the same scenario A then runs DEL and deletes **B's** lock, letting a third worker in. The value should be a random token, and release should be a script: delete only if the value is still mine.

**3. No fencing.** Even with a correct release, a timed lease cannot stop a paused holder from acting late. The fix lives at the resource: every lock acquisition gets a monotonically increasing token, and the database write is conditional on it, or more simply on the invoice's state.

**4. Redis failover.** The lock lives on one primary with async replication. Primary dies after granting A the lock, the replica is promoted without the key, B gets the lock.

**What to do instead.** Make finalisation idempotent and guarded by the database:
- UPDATE invoices SET status = 'processing' WHERE id = N AND status = 'pending', and proceed only if one row changed.
- Idempotency key (invoice ID) on the tax provider call and on sending.
- Record "sent" transactionally (outbox) so a retry does not resend.

With that in place the Redis lock is optional: keep it, fixed per point 2, purely to avoid wasted duplicate work. That is the legitimate use of this kind of lock: efficiency, not correctness.`,
  },
  {
    id: 'dist-raft',
    track: 'distributed',
    mode: 'explain',
    level: 3,
    minutes: 25,
    title: 'Consensus, from memory',
    prompt: `Explain how a Raft cluster of five nodes elects a leader and replicates a write, well enough that a colleague could draw the message flow afterwards.

Then answer: why a majority and not "all nodes" or "any two"? What stops two leaders from both committing writes? And what does a client pay for this safety?`,
    rubric: [
      'Election: time is divided into terms; a follower that hears no heartbeat within a randomised timeout becomes a candidate, increments the term and requests votes; each node votes at most once per term; a majority of votes wins.',
      'Replication: the leader appends the command to its log and sends it to followers; an entry is committed once it is stored on a majority, after which the leader applies it and replies to the client.',
      'Why a majority: any two majorities share at least one node, so a new leader\'s electorate always includes someone who holds every committed entry; with 2f+1 nodes the cluster survives f failures.',
      'Election restriction: a node refuses to vote for a candidate whose log is less up to date than its own, which is what ensures a new leader already contains all committed entries.',
      'Stale leaders: a deposed or partitioned leader cannot gather a majority of acknowledgements so cannot commit, and steps down as soon as it sees a higher term; terms act as a fencing mechanism.',
      'Cost: every write waits for a round trip to a majority and a durable write on each; a minority partition cannot make progress at all; linearizable reads also need care (leader leases or a quorum round).',
    ],
    reference: `**Election.** Every node is a follower, candidate or leader. The leader sends heartbeats. Each follower has an election timeout, randomised (say 150 to 300 ms) so they do not all fire together. On timeout a follower increments its **term**, votes for itself and sends RequestVote to the others. A node grants its vote if it has not voted in that term and the candidate's log is at least as up to date as its own (compare last entry's term, then index). Three votes of five wins. If the vote splits, timeouts fire again with new random delays.

**Replication.** Client sends a command to the leader. The leader appends it to its log and sends AppendEntries to all followers, including the index and term of the preceding entry so followers can detect and repair divergence. When the entry is on three of five nodes it is **committed**; the leader applies it to its state machine, answers the client, and tells followers the new commit index in subsequent messages.

**Why a majority.** Any two groups of three out of five overlap in at least one node. A committed entry is on a majority; a new leader needs votes from a majority; so at least one voter has the entry, and the up-to-date check means the winner has it too. Requiring all five would mean one failure halts the cluster. Allowing any two would let two disjoint pairs decide different things.

**Two leaders.** During a partition an old leader on the minority side may still think it leads. It cannot get three acknowledgements, so nothing it accepts is ever committed. The majority side elects a leader in a higher term; when the old one sees that term it reverts to follower and its uncommitted entries are overwritten.

**The bill.** Each write costs a network round trip to the nearest majority plus an fsync on each, so latency is set by the median-ish node, and throughput by one leader. Fewer than three nodes reachable means no writes at all: the system chooses consistency over availability. Reads through the leader need a lease or a heartbeat round to be linearizable.`,
  },
]
