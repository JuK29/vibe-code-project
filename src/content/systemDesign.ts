import type { Task } from '../types'

export const systemDesign: Task[] = [
  {
    id: 'sd-url-shortener',
    track: 'system-design',
    mode: 'design',
    level: 1,
    minutes: 30,
    title: 'A URL shortener that survives success',
    prompt: `Design a URL shortening service.

- 100 million new links per month
- Redirects outnumber creations roughly 100 to 1
- Links never expire unless the owner deletes them
- Redirect latency matters; creation latency matters much less

Cover the numbers, the API, how short codes are generated, the storage, and the redirect path. Say which trade-offs you are making on purpose.`,
    rubric: [
      'Turns the brief into numbers: about 40 writes/s and 4,000 redirects/s on average, and a few terabytes of storage over five years (6 billion rows at a few hundred bytes each).',
      'Picks a code length from the keyspace: base62 with 7 characters gives about 3.5 trillion codes, comfortably more than needed.',
      'Chooses a code generation scheme and names its weakness: counter or pre-allocated ID ranges (no collisions, but guessable and needs coordination) versus hash or random (needs a collision check on insert).',
      'Chooses storage to fit the access pattern: a key-value lookup by short code, partitioned by code, with replication. Does not reach for joins or cross-row transactions it does not need.',
      'Designs the read path for speed: cache hot codes in memory or at the CDN edge, and reasons about 301 versus 302 (permanent redirects are cached by browsers, which cuts load but blinds analytics and makes deletion unreliable).',
      'Addresses abuse and edge cases: malicious target URLs, rate limiting creation, hot links, and what deletion means when responses are cached.',
    ],
    reference: `**Numbers.** 100M/month is about 40 writes/s; at 100:1 that is 4,000 redirects/s average, maybe 3 to 5 times that at peak. Five years is 6B links; at ~500 bytes each that is about 3 TB before replication. Small enough that the hard part is the read path, not the data volume.

**Codes.** 62^7 is about 3.5 trillion. A counter encoded in base62 never collides, but codes are sequential and guessable; hand each app server a range of IDs from a coordinator so there is no per-request coordination, and scramble the ID (a bijective shuffle) if enumeration matters. Random or hashed codes avoid the coordinator but need insert-if-absent and a retry.

**Storage.** One lookup: code to URL. Any partitioned key-value store works, keyed by code. Custom aliases are just a uniqueness check on the same key.

**Redirects.** Read-through cache in front of the store; the distribution is heavily skewed, so a modest cache absorbs most traffic. 302 keeps every hit visible to you (analytics, deletion works); 301 offloads to browsers and you lose both.

**Trade-offs to say out loud.** Guessability versus coordination; analytics versus cacheability; eventual consistency on replicas is fine for reads a second after creation only if the creator reads their own write.`,
  },
  {
    id: 'sd-estimate-video',
    track: 'system-design',
    mode: 'estimate',
    level: 1,
    minutes: 15,
    title: 'How big is a video platform?',
    prompt: `A video service has 5 million daily active users.

- 2% of them upload one video a day, 3 minutes long on average
- Every user watches 30 minutes a day
- You store each video in four renditions (1080p, 720p, 480p, 240p)

Estimate the new storage needed per day and per year, and the egress bandwidth, average and peak. State every assumption. Then say what the numbers tell you about where the money goes.`,
    rubric: [
      'States assumptions explicitly, especially bitrates per rendition (for example about 5, 2.5, 1 and 0.5 Mbps) and the average bitrate viewers actually receive.',
      'Storage: 100,000 uploads a day, 300,000 minutes, landing in the tens of terabytes per day and single-digit petabytes per year before replication.',
      'Egress: 150 million viewing minutes a day, landing at a few hundred gigabits per second on average, or a few petabytes per day.',
      'Separates peak from average, with a stated ratio (2 to 3 times is typical for a consumer service concentrated in evening hours).',
      'Draws the conclusion: delivery dwarfs storage growth, so the design and the cost are dominated by the CDN and by bitrate choices, not by the upload pipeline.',
      'Sanity-checks the result some second way, for example via concurrent viewers times bitrate.',
    ],
    reference: `**Storage.** 5M × 2% = 100k uploads/day × 3 min = 300k minutes/day. A ladder of 5 + 2.5 + 1 + 0.5 = 9 Mbps is about 67 MB per minute across all renditions. 300k × 67 MB ≈ 20 TB/day, about 7 PB/year, before replication (multiply by 2 to 3) and before the original source file.

**Egress.** 5M × 30 min = 150M minutes/day. At an average delivered bitrate of 2.5 Mbps (about 19 MB/min) that is roughly 2.8 PB/day. As a rate: 150M minutes spread over 1,440 minutes is about 104k concurrent viewers on average; × 2.5 Mbps ≈ 260 Gbps. Peak at 2 to 3 times: 500 to 800 Gbps.

**Reading the numbers.** You send more bytes in a week than you add in storage in a year. Egress is the cost and the engineering problem: CDN contracts, cache hit rate, per-title encoding and adaptive bitrate decisions matter far more than the upload path. Most stored video is rarely watched, so cold storage tiers for the long tail are the storage lever.

The check: two independent routes to the egress figure (bytes per day, and concurrency × bitrate) agree.`,
  },
  {
    id: 'sd-explain-caching',
    track: 'system-design',
    mode: 'explain',
    level: 1,
    minutes: 15,
    title: 'Caching strategies and the stampede',
    prompt: `Explain to a mid-level engineer how cache-aside, write-through and write-behind differ, and when you would use each.

Then explain what a cache stampede is, why it turns a small blip into an outage, and at least two ways to prevent it.`,
    rubric: [
      'Cache-aside: the application reads the cache, falls back to the database on a miss and populates the cache; writes go to the database and invalidate or update the entry. Simple and resilient to cache loss, but the first read is slow and stale windows exist.',
      'Write-through: writes go through the cache to the database synchronously, so the cache is always warm and consistent for written keys, at the cost of write latency and caching data nobody reads.',
      'Write-behind: writes are acknowledged from the cache and flushed to the database asynchronously. Fast and good for batching, but data is lost if the cache dies before flushing.',
      'Explains the stale-data race in cache-aside (a reader repopulates with an old value around a concurrent write) or otherwise shows that invalidation is the hard part; mentions TTL as the safety net.',
      'Stampede: a hot key expires or the cache restarts, and many concurrent requests all miss and all hit the database for the same expensive value, overloading it, which slows the recompute, which lengthens the stampede.',
      'Gives at least two real mitigations: one-flight locking or request coalescing, serve-stale-while-revalidate, probabilistic early refresh, jittered TTLs, or warming before cutover.',
    ],
    reference: `**Cache-aside** (lazy loading) is the default: app checks cache, on a miss reads the database and sets the entry with a TTL; on write, update the database then delete the key. The cache can vanish and the system still works. Weaknesses: cold misses, and a race where a reader that fetched the old row writes it into the cache after a writer's delete. Deleting rather than setting on write, plus a TTL, bounds the damage.

**Write-through** puts the cache in the write path so reads after writes are hits and consistent. You pay on every write and fill the cache with keys that may never be read.

**Write-behind** acknowledges after the cache write and persists later in batches. Great throughput; the price is durability, so it suits counters and metrics, not money.

**Stampede.** Many requests miss on the same key at once (expiry of a hot key, a deploy, a cache node restart) and each recomputes. The database gets N copies of its most expensive query at the moment it has no cache in front of it; latency rises, requests pile up, retries add more. Prevent it by letting exactly one caller recompute while the others wait or get the stale value, by refreshing hot keys before they expire, and by adding jitter to TTLs so keys written together do not expire together.`,
  },
  {
    id: 'sd-decide-async',
    track: 'system-design',
    mode: 'decide',
    level: 1,
    minutes: 20,
    title: 'Queue it, or call it?',
    prompt: `Your checkout service charges the card, then has to send a confirmation email, award loyalty points, and notify the analytics pipeline. Today all four are synchronous HTTP calls inside the request, and checkout fails when the email provider is slow.

Half the team wants a message queue. The other half says a queue is one more thing to operate and debug.

Write the decision record: what you would do, and what it costs.`,
    rubric: [
      'Separates what the user is waiting for (the charge result) from what merely has to happen eventually (email, points, analytics), and keeps only the former in the request path.',
      'Names the reliability gap between the database commit and the publish: without an outbox or change data capture, a crash between the two loses the event or publishes one for an order that rolled back.',
      'Accepts at-least-once delivery and therefore requires idempotent consumers, with a concrete mechanism such as deduplicating on order ID.',
      'Covers failure handling on the async side: retries with backoff, a dead-letter queue, and alerting on its depth and on consumer lag.',
      'States the costs honestly: eventual consistency the user can see (points arrive later), harder debugging and tracing, and a new piece of infrastructure to run.',
      'Makes a clear decision and says under what conditions it would be the wrong one or should be revisited.',
    ],
    reference: `**Decision.** Charge synchronously. Commit the order and an outbox row in the same transaction. A relay publishes "order placed"; email, loyalty and analytics each consume it independently.

**Why.** The email provider's availability should not be multiplied into checkout's. Three synchronous dependencies at 99.9% each cap you near 99.7% before your own failures. The user needs the payment result now; nothing else.

**What it takes to do properly.** The outbox (or CDC on the orders table) closes the dual-write gap. Delivery is at-least-once, so the loyalty consumer must be idempotent: a unique key on (order_id, reason). Poison messages go to a dead-letter queue with an alert; consumer lag is a first-class metric.

**What gets worse.** "Where are my points?" becomes a possible support question, so the UI should say "pending". A failure is no longer one stack trace; you need correlation IDs across the queue. You now operate a broker.

**When not to.** At low volume with one flaky dependency, a simpler step is a short timeout and a background retry table for the email alone. Revisit if any consumer turns out to need a synchronous answer (for example fraud checks that must block the order).`,
  },
  {
    id: 'sd-rate-limiter',
    track: 'system-design',
    mode: 'design',
    level: 2,
    minutes: 30,
    title: 'A rate limiter for a public API',
    prompt: `Your API gateway runs as 40 instances across two regions and serves 50,000 requests per second. Product wants per-API-key limits (for example 100 requests per second with short bursts allowed) and a much lower limit for unauthenticated traffic per IP.

Design the rate limiter. Be explicit about the algorithm, where the counters live, and what happens when the thing holding the counters is slow or down.`,
    rubric: [
      'Chooses an algorithm and compares it to at least one alternative: token bucket (allows controlled bursts, two numbers per key), fixed window (cheap but allows double the limit across a boundary), sliding window log or counter (more accurate, more state).',
      'Decides where state lives and what that costs: a shared store such as Redis gives a global view at the price of a network hop per request; local counters are free but each instance only sees its share.',
      'Makes the check-and-decrement atomic (a Lua script, an atomic increment with expiry, or equivalent) and explains the race that otherwise lets concurrent requests through.',
      'Decides fail-open versus fail-closed when the counter store is unavailable, with a reason, and bounds the added latency with a tight timeout.',
      'Specifies client-facing behaviour: 429 with Retry-After and remaining-quota headers, so well-behaved clients can back off.',
      'Addresses scale and geography: hot keys, per-region versus global limits, and reducing store round trips (local token leases or batching) at 50k requests per second.',
    ],
    reference: `**Algorithm.** Token bucket per key: capacity is the burst, refill rate is the sustained limit. Store (tokens, last_refill) and compute the refill lazily on each request. Fixed windows are simpler but let a client send 2× the limit straddling a boundary; a sliding-window counter fixes that with two counters and a weighted sum.

**State.** With 40 instances, purely local limits are wrong by up to 40× unless traffic is perfectly sticky. Use a regional Redis cluster keyed by API key, with the refill-and-take done in one Lua script so two gateways cannot both spend the last token. At 50k rps a round trip per request is a lot: give each instance a small local lease (take 10 tokens at once, spend locally) and accept slight overshoot.

**Failure.** For a protective limiter, fail open with a conservative local fallback limit, and a timeout of a few milliseconds; a limiter outage must not become an API outage. For limits that guard money or abuse-sensitive endpoints, fail closed.

**Regions.** Enforce per region (limit/2 each, or weighted by traffic). True global accuracy requires cross-region coordination on the hot path and is rarely worth it.

**Contract.** 429, Retry-After, and X-RateLimit style headers. IP limits need care behind NAT and proxies: trust X-Forwarded-For only from your own edge.`,
  },
  {
    id: 'sd-critique-orders',
    track: 'system-design',
    mode: 'critique',
    level: 2,
    minutes: 20,
    title: 'Review: the order pipeline an agent proposed',
    prompt: `An agent produced this design note. It reads well and the team is inclined to approve it. Find what is wrong with it, in order of severity, and say what you would change.

> **Order service design.** The API handler writes the order row to Postgres and then publishes an OrderCreated event to Kafka. For reliability, the publish is wrapped in a try/catch and retried up to 3 times.

> Order IDs are auto-incrementing integers and appear in the URL as /orders/12345, which keeps them short and easy to debug.

> The inventory consumer decrements stock by the ordered quantity each time it receives an OrderCreated event. The email consumer sends the confirmation.

> For read performance, order details are cached in Redis with a 24 hour TTL. We invalidate the cache whenever the order is updated.

> Kafka guarantees delivery, so no order events will be lost.`,
    rubric: [
      'Dual write: the database commit and the Kafka publish are not atomic. A crash or three failed retries after commit leaves an order with no event; the fix is a transactional outbox or change data capture.',
      'Non-idempotent consumer: Kafka delivery is at-least-once, so a redelivery or consumer restart decrements stock twice (and sends two emails). Consumers must deduplicate on order ID.',
      'Sequential IDs in URLs leak order volume to anyone and invite enumeration; at minimum every read needs an ownership check, and an opaque public ID is better.',
      'Challenges the closing claim: the broker guaranteeing delivery of what it accepted says nothing about events that were never published, or about processing exactly once.',
      'Cache: a 24 hour TTL on a mutable object (order status changes within minutes) makes any missed or raced invalidation a day-long bug; notes the read-repopulate race or proposes a short TTL.',
      'Spots something missing rather than wrong: what happens when stock is insufficient after the order is already accepted (compensation), or ordering of events for the same order (partition key).',
    ],
    reference: `In severity order:

**1. Lost events.** Write-then-publish is a dual write. If the process dies after the commit, or Kafka is unreachable for longer than three quick retries, the order exists and nothing downstream ever hears about it. No stock reserved, no email. Fix: write an outbox row in the same transaction and relay it, or use CDC.

**2. Double effects.** Consumers will see duplicates: rebalances, retries, and the outbox relay itself are at-least-once. "Decrement on every event" oversells in reverse. Record processed order IDs (unique constraint) in the same transaction as the decrement.

**3. "Kafka guarantees delivery."** True only for what was acknowledged by the broker, and only as at-least-once. The sentence hides both problems above; a confident wrong summary is the most dangerous line in the note.

**4. IDs.** /orders/12345 tells competitors your order count and makes authorization bugs trivially exploitable. Use a random public identifier and check ownership regardless.

**5. Cache.** Orders mutate most in their first hour. Invalidate-on-update has a race with concurrent readers repopulating old data, and a 24 h TTL makes that stale for a day. Short TTL, or do not cache something this cheap to read by primary key.

**Missing.** What if inventory says no? The order is already confirmed; you need a compensation path. Also key events by order ID so per-order ordering holds.`,
  },
  {
    id: 'sd-timeline',
    track: 'system-design',
    mode: 'design',
    level: 2,
    minutes: 40,
    title: 'The home timeline',
    prompt: `Design the home timeline for a social app: when a user opens the app, they see recent posts from the accounts they follow, newest first.

- 200 million daily active users, each opening the timeline about 10 times a day
- Users follow 200 accounts on average; a few accounts have tens of millions of followers
- About 100 million posts a day
- The timeline should load in under 200 ms

Ranking is out of scope. Focus on how timelines get built and served.`,
    rubric: [
      'Runs the numbers: roughly 23,000 timeline reads per second and 1,200 posts per second on average, making this overwhelmingly read-heavy.',
      'Explains fan-out on write: on each post, push the post ID into a precomputed timeline per follower, making reads a single cheap lookup at the cost of write amplification (about 200 inserts per post on average).',
      'Explains fan-out on read: merge recent posts from all followees at read time, cheap to write but hundreds of lookups per read.',
      'Identifies the celebrity problem (one post becoming tens of millions of writes) and resolves it with a hybrid: push for ordinary accounts, pull and merge for very large ones.',
      'Stores timelines sensibly: capped lists of post IDs in an in-memory store, hydrated from a post store and cache; inactive users are not fanned out to and are rebuilt on demand.',
      'Handles the edges: cursor-based pagination rather than offsets, tolerable staleness and ordering, and what happens on follow, unfollow or delete.',
    ],
    reference: `**Numbers.** 2B timeline reads/day ≈ 23k/s (peak perhaps 2 to 3×). 100M posts/day ≈ 1.2k/s. With 200 followers on average, push fan-out is ≈ 230k timeline inserts/s: large but each is a tiny append.

**Push (fan-out on write).** A fan-out worker reads the author's follower list and prepends the post ID to each follower's timeline list, kept in memory (Redis-style lists capped at a few hundred entries). Reads are one list fetch plus hydrating post bodies from a cache. Fast reads, which is what the latency target demands.

**Pull (fan-out on read).** Fetch recent posts from each of 200 followees and merge. No write cost, but too slow and too heavy at 23k reads/s.

**Hybrid.** Push for normal accounts. For accounts above a follower threshold, skip fan-out; at read time merge the precomputed list with recent posts from the few celebrities the reader follows. This caps write amplification without making reads expensive.

**Details.** Only fan out to users active recently; rebuild a timeline by pull when a dormant user returns. Timelines hold IDs only; deletes are filtered at hydration. Paginate with a cursor (last seen post ID), since offsets shift as new posts arrive. Fan-out is asynchronous, so a post appearing a few seconds late is acceptable; the author should see their own post immediately (insert it client side or read-your-writes on their own timeline).`,
  },
  {
    id: 'sd-chat',
    track: 'system-design',
    mode: 'design',
    level: 3,
    minutes: 45,
    title: 'Messaging at 50 million users',
    prompt: `Design the backend for a chat app with one-to-one and group conversations (groups up to 500 members).

- 50 million daily active users, 40 messages sent per user per day
- Messages must not be lost and must appear in the same order for everyone in a conversation
- Users are on flaky mobile networks and are often offline
- Delivery to an online recipient should feel instant

Focus on the connection layer, the path a message takes, ordering and delivery guarantees, and storage. Skip end-to-end encryption and media.`,
    rubric: [
      'Connection layer: persistent connections (WebSocket or similar) to stateful gateway servers, plus a registry mapping each user or device to the gateway holding its connection, and a sense of scale (tens of millions of concurrent connections, hundreds of gateways).',
      'Message path: the sender\'s message is durably stored before it is acknowledged, then routed to the recipients\' gateways; offline recipients get a push notification and sync later.',
      'Delivery guarantee: at-least-once with client-generated message IDs for deduplication, so retries over flaky networks do not create duplicates.',
      'Ordering: a per-conversation sequence number assigned server-side at a single point, rather than client or wall-clock timestamps.',
      'Storage and sync: messages partitioned by conversation and ordered by sequence; clients catch up by asking for everything after their last seen sequence number.',
      'Treats groups, presence and typing indicators appropriately: group sends fan out on delivery rather than copying storage, and presence is ephemeral and lossy, kept off the durable path.',
    ],
    reference: `**Numbers.** 2B messages/day ≈ 23k/s average. Perhaps 20 to 30M concurrent connections; at a few hundred thousand per gateway that is on the order of 100 gateway servers.

**Connections.** Clients hold a WebSocket to a gateway. Gateways are stateful, so a session registry (user/device → gateway, with a TTL heartbeat) lets any service find where to deliver. Gateway loss means clients reconnect elsewhere and resync.

**Send path.** Client sends {client_msg_id, conversation_id, body}. The chat service assigns the next sequence number for that conversation, persists the message, then acks the sender. Persist-before-ack is what "not lost" means. It then looks up each recipient's gateways and pushes; anyone not connected gets a mobile push.

**Guarantees.** The client retries until acked, so the server dedupes on (conversation_id, client_msg_id). Delivery to recipients is at-least-once; they dedupe on sequence number.

**Ordering.** One writer per conversation assigns sequence numbers (a partitioned log keyed by conversation, or a conditional write on the conversation's counter). Wall-clock timestamps would reorder under skew.

**Storage.** Wide-column store, partition key conversation_id, clustering key sequence. Sync is "give me conversation X after sequence N", the same query for offline catch-up and for reconnects. Per-user state holds last-read sequence per conversation.

**Groups.** Store the message once; fan out delivery to members' gateways. Presence and typing ride a separate, lossy pub/sub; dropping them is harmless.`,
  },
]
