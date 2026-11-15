import type { Task } from '../types'

export const data: Task[] = [
  {
    id: 'data-index',
    track: 'data',
    mode: 'explain',
    level: 1,
    minutes: 20,
    title: 'What an index really buys you',
    prompt: `Explain how a B-tree index makes this query fast on a table of 200 million rows, and what the database would do without it:

> SELECT * FROM orders WHERE customer_id = 42 AND created_at > '2026-01-01' ORDER BY created_at DESC LIMIT 20

Say which index you would create and why the column order matters. Then explain why "just index everything" is bad advice.`,
    rubric: [
      'Structure: a B-tree keeps keys sorted in pages with high fan-out, so finding a key takes a handful of page reads (logarithmic, depth 3 to 4 at this size) instead of scanning 200 million rows.',
      'Chooses a composite index on (customer_id, created_at): the equality column first narrows to one customer\'s contiguous range, within which entries are already sorted by time.',
      'Explains that this also serves the ORDER BY and LIMIT: the database walks the range backwards and stops after 20 entries, with no sort step.',
      'Column order: the index is usable only from its leftmost columns, so (created_at, customer_id) would force scanning every customer\'s orders in the date range.',
      'Notes the heap lookups: the index gives row locations and each row is then fetched from the table, unless the index covers the query; SELECT * prevents an index-only scan.',
      'Costs of indexes: every insert, update and delete must maintain each one; they take disk and memory and compete for cache; low-selectivity indexes go unused by the planner.',
    ],
    reference: `**Without an index** the database reads every page of the table (a sequential scan of 200M rows), filters, sorts the survivors and returns 20. Seconds to minutes, and it evicts useful pages from memory on the way.

**With a B-tree.** An index is a sorted tree of (key, row pointer) entries. Each page holds hundreds of keys, so the tree is very shallow: 200M entries fit in three or four levels. Finding the starting point costs three or four page reads, most of them cached.

**The index to create:** (customer_id, created_at). All entries for customer 42 are adjacent, and within them sorted by created_at. The database descends to the last entry for customer 42, walks backwards while created_at > 2026-01-01, and stops at 20. It touches about 20 index entries and does 20 heap fetches. No sort.

**Column order.** A composite index is sorted by the first column, then the second. With (created_at, customer_id) the rows for customer 42 are scattered across the whole date range, so the database would scan every order since January. Rule of thumb: equality columns first, then the range or sort column.

**Heap fetches.** Because the query selects all columns, each match needs a visit to the table row. If it selected only columns present in the index, an index-only scan would skip that.

**Why not index everything.** Each index is a second copy of some columns that must be updated on every write: five indexes turn one insert into six writes, plus WAL. They consume disk and, more importantly, buffer cache. An index on a low-cardinality column (status with three values) will not be used, since reading a third of the table through an index is slower than scanning it. Index for the queries you actually run, and check with EXPLAIN.`,
  },
  {
    id: 'data-estimate-table',
    track: 'data',
    mode: 'estimate',
    level: 1,
    minutes: 15,
    title: 'Will it fit in memory?',
    prompt: `A Postgres table of user events has 500 million rows:

- id (8-byte integer), user_id (8-byte integer), type (2-byte integer), ts (8-byte timestamp)
- payload: JSON, 300 bytes on average

There is a B-tree index on (user_id, ts). The server has 64 GB of RAM.

Estimate the size of the table and of the index. Then say what the numbers mean for query performance, and what you would do about it.`,
    rubric: [
      'Accounts for per-row overhead beyond the column data (a tuple header and item pointer of roughly 28 bytes in Postgres, plus alignment padding), landing near 350 to 400 bytes per row.',
      'Table size: on the order of 150 to 200 GB.',
      'Index size: about 16 bytes of key plus per-entry overhead, with pages not completely full, landing on the order of 15 to 25 GB.',
      'Conclusion: the index fits in memory and the table does not, so index lookups are fast but fetching the rows hits disk unless the rows wanted are in the cached portion.',
      'Relates this to access pattern: if queries mostly touch recent events, the hot set may still fit; if they range over a user\'s whole history, each row can be a random read.',
      'Proposes a proportionate response: partition by time so old data and its indexes fall out of the hot set, archive or drop old partitions, slim the payload; not immediately a bigger machine or sharding.',
    ],
    reference: `**Row size.** Columns: 8 + 8 + 2 + 8 = 26 bytes fixed, about 300 for the payload. Postgres adds a 23-byte tuple header (24 with alignment) and a 4-byte line pointer, plus padding to align the 8-byte columns. Call it 360 bytes per row.

**Table.** 500M × 360 B = 180 GB. Pages are not perfectly full and updates leave dead space, so 180 to 220 GB on disk.

**Index.** Each entry: 16 bytes of key + 8 bytes of tuple header + 4 bytes of line pointer ≈ 28 to 32 bytes. Leaf pages average perhaps 70 to 90% full. 500M × ~36 B ≈ 18 GB; say 15 to 25 GB.

**Meaning.** With 64 GB of RAM (shared_buffers plus OS page cache), the whole index can stay cached; finding which rows match is always fast. The table is three times RAM. So the cost of a query is the number of distinct table pages it must fetch that are not in cache. Rows for one user are scattered across the table in arrival order, so "last 50 events for a user" is up to 50 random reads if cold: tens of milliseconds on SSD, fine. "All events for a user this year" may be thousands of random reads.

**Mostly-recent access saves you.** If 90% of queries touch the last few weeks, that slice is maybe 20 GB and stays hot.

**What to do.**
- Partition by month on ts. Queries with a time bound touch few partitions; each partition's index is small; dropping old data is a metadata operation instead of a massive DELETE.
- Move old partitions to cheaper storage, or aggregate and drop them.
- If the payload is rarely read, the big rows are costing cache for nothing: consider keeping it out of the hot table.
- More RAM is a legitimate, cheap fix too. Sharding is not warranted by 200 GB.`,
  },
  {
    id: 'data-decide-telemetry',
    track: 'data',
    mode: 'decide',
    level: 1,
    minutes: 20,
    title: 'Where should the sensor data live?',
    prompt: `50,000 industrial devices each send a reading (about 20 numeric fields) every 10 seconds. The product needs three things:

- the latest reading for any device, instantly
- a chart of one device over any time range in the last 90 days
- daily aggregates across the whole fleet, kept for five years

The team currently has one Postgres instance and knows it well. Decide where this data should live. Write the decision record.`,
    rubric: [
      'Quantifies the load: 5,000 writes per second, about 430 million rows per day, and tens of gigabytes per day raw, so 90 days is tens of billions of rows.',
      'Lets the access patterns drive the model: the natural key is (device, time), data is append-only, queries are by device and time range, so time-partitioning and clustering by device are what matter.',
      'Handles the three needs separately instead of with one table: a small latest-value table or cache, the raw time series, and precomputed rollups for fleet aggregates.',
      'Plans the lifecycle: raw data dropped after 90 days by partition, downsampled or aggregated data retained for five years; mentions compression of time-series data.',
      'Compares real options with their costs (Postgres with time partitioning or a time-series extension, a wide-column store, a columnar analytics store) rather than naming one product.',
      'Decides, weighing the team\'s existing skills against the workload, and states the signal that would trigger a revisit.',
    ],
    reference: `**Numbers.** 50,000 / 10 s = 5,000 inserts/s, steady. 432M rows/day. At ~100 to 200 bytes per row that is 40 to 80 GB/day raw; 90 days is ~39 billion rows and several terabytes uncompressed. Time-series data compresses 10× or better in columnar form.

**Shape of the workload.** Append-only, never updated, always queried by device and time range, and old data loses value fast. That is the textbook time-series shape: partition by time, order by (device_id, ts).

**Three needs, three structures.**
- **Latest reading:** a 50,000-row table upserted on ingest (or a cache). Trivial.
- **Device chart:** the raw series, partitioned by day, indexed or clustered by (device_id, ts). A 90-day chart should read downsampled data (1-minute or 1-hour averages), not 777,600 raw points.
- **Fleet aggregates:** rollups computed incrementally (continuous aggregates or a scheduled job) into a small daily table kept for five years. Never scan raw data for these.

**Options.**
- **Postgres + time-series extension (hypertables, compression, continuous aggregates).** Handles 5k inserts/s comfortably with batching. Team already operates Postgres. Retention is "drop chunk".
- **Wide-column store (Cassandra-style)**, partition key (device, day). Scales writes horizontally and gives effortless TTLs, but fleet-wide aggregation is awkward and the team has to learn to run it.
- **Columnar analytics store (ClickHouse-style).** Excellent compression and aggregates; more than is needed at this size.

**Decision.** Postgres with time partitioning and a time-series extension, on a separate instance from the transactional database, with batched ingest behind a queue so ingestion survives a database restart. Rationale: the volume is within one node's reach once compressed, and operational familiarity is worth more than headroom not yet needed.

**Revisit when** the device count grows 10×, ingest lag appears at peak, or ad hoc fleet-wide analysis over raw data becomes a real requirement.`,
  },
  {
    id: 'data-last-seat',
    track: 'data',
    mode: 'diagnose',
    level: 2,
    minutes: 20,
    title: 'Two people, one seat',
    prompt: `A ticketing system occasionally sells the same seat twice. The booking code, running in a transaction at the default isolation level (read committed), does this:

> 1. SELECT status FROM seats WHERE id = :seat
> 2. if status is 'free': INSERT INTO bookings (seat_id, user_id) ...
> 3. UPDATE seats SET status = 'sold' WHERE id = :seat
> 4. COMMIT

Explain precisely how the double sale happens despite the transaction. Then give at least three different ways to prevent it and compare them.`,
    rubric: [
      'Walks through the interleaving: two transactions both read "free" before either writes, so both pass the check and both insert a booking; a transaction gives atomicity but at read committed it does not stop another transaction reading the same row meanwhile.',
      'Names the class of bug: a check-then-act race (lost update or write skew), where a decision is based on a read that is stale by the time of the write.',
      'Fix: make the check and the write one atomic statement, for example UPDATE seats SET status = sold WHERE id = ? AND status = free, and proceed only if a row was affected.',
      'Fix: take a row lock on the read with SELECT FOR UPDATE, so the second transaction waits and then sees "sold"; mentions contention or deadlock risk.',
      'Fix: let the database enforce the invariant with a unique constraint on bookings(seat_id), or use optimistic concurrency with a version column, or serializable isolation with retry.',
      'Compares the approaches and notes limits: serializable requires handling retries; snapshot or repeatable read alone does not prevent this pattern in general; a constraint is the strongest backstop because it holds whatever the application does.',
    ],
    reference: `**The interleaving.**
- T1: SELECT → free
- T2: SELECT → free (T1 has written nothing yet; even if it had, read committed would show the last committed value)
- T1: INSERT booking, UPDATE seat, COMMIT
- T2: INSERT booking, UPDATE seat (sets sold again, harmlessly), COMMIT

Two bookings. Each transaction was atomic and each statement saw committed data. Nothing in read committed says the row you read stays that way until you write. It is a **check-then-act** race: the invariant "one booking per seat" spans a read and a later write.

**Ways to prevent it.**
1. **Atomic conditional write.** UPDATE seats SET status = 'sold' WHERE id = :seat AND status = 'free'. The row lock taken by the update serialises the two; the second finds status no longer free and affects 0 rows. Check the row count, then insert the booking. Simple, fast, no extra round trip.
2. **Pessimistic lock.** SELECT ... FOR UPDATE in step 1. T2 blocks until T1 commits, then reads sold. Easy to reason about; holds locks for the transaction's duration, so keep it short and lock in a consistent order to avoid deadlocks.
3. **Unique constraint** on bookings(seat_id). The second INSERT fails. This is the backstop that holds even when some other code path forgets the pattern. Handle the violation as "seat taken".
4. **Optimistic concurrency.** Read a version, UPDATE ... WHERE version = :v, retry or fail on 0 rows. Good when conflicts are rare.
5. **Serializable isolation.** The database detects the dangerous pattern and aborts one transaction. Correct with no code changes besides a retry loop, at some throughput cost.

**Compare.** Use 1 or 2 for the logic and 3 regardless. Repeatable read / snapshot isolation is not enough by itself in general: it prevents some lost updates but not write skew where the two transactions write different rows. For a hot on-sale, the row is the bottleneck either way, which is a queueing problem, not an isolation one.`,
  },
  {
    id: 'data-sharding',
    track: 'data',
    mode: 'design',
    level: 2,
    minutes: 30,
    title: 'The database that is running out of road',
    prompt: `A B2B SaaS product runs on one Postgres primary with two replicas. The database is 2 TB and growing 100 GB a month; the largest table (activity records) is 1.4 TB. Write load pins the primary at 80% CPU at peak. There are 8,000 tenants; the largest three account for 30% of the data. Nearly every query is scoped to one tenant.

The CTO asks for "a sharding plan". Write the plan, including what you would try before sharding and how you would migrate without downtime.`,
    rubric: [
      'Pushes back constructively: lists cheaper steps first (query and index fixes, a bigger machine, moving reads to replicas, partitioning the big table, archiving old data, moving the largest table or a workload out) and says what evidence would make sharding necessary.',
      'Chooses tenant ID as the shard key and justifies it: queries are tenant-scoped, so each stays on one shard and keeps its transactions and joins.',
      'Deals with skew: the three largest tenants need placement by lookup rather than by hash, possibly a dedicated shard each.',
      'Routing and rebalancing: a directory mapping tenants (or many logical shards) to physical databases, so tenants can be moved without rehashing everything.',
      'States what is lost: cross-tenant queries and transactions, global unique constraints and sequences; and what replaces them (an analytics copy, globally unique IDs).',
      'Online migration: copy a tenant while writes continue (logical replication or dual write plus backfill), verify, cut over tenant by tenant with a rollback path, starting with small tenants.',
    ],
    reference: `**Before sharding.** Sharding is permanent complexity; exhaust what is cheaper.
- Look at the top queries by total time. 80% CPU is often a few missing indexes or a chatty ORM.
- Scale up. A 2 TB database is not large for one modern machine.
- Reads to replicas, with care for replication lag.
- **Partition the 1.4 TB activity table** by time (or by tenant hash). Smaller indexes, cheap retention.
- Archive: does activity older than a year need to be in the primary at all?
- Move the activity table to its own database: one table is 70% of the problem.

Shard when the write load of the core data, after all that, still exceeds one primary, or when one tenant's load must be isolated from the others.

**Shard key: tenant_id.** Almost every query carries it, so a request touches exactly one shard, and transactions and joins within a tenant keep working.

**Placement.** Not hash-modulo: the top three tenants are 30% of data, and hash placement cannot isolate or move them. Use a **directory**: tenant → logical shard (say 1,024 of them) → physical database. Start with a few physical databases; rebalance by moving logical shards. Give the giants their own.

**What you give up.** Cross-tenant queries (admin dashboards, billing rollups) need a separate analytics store fed by CDC. Sequences collide across shards: use UUIDv7 or IDs with a shard prefix. Schema migrations run N times. Global uniqueness (email across all tenants) needs a small global table.

**Migration without downtime, per tenant.**
1. Make the application route every query through a tenant-aware data layer, while everything still points at the old database. This is most of the work.
2. Start logical replication of one tenant's rows to the new shard; let it catch up.
3. Verify with row counts and checksums.
4. Brief write pause for that tenant (seconds), confirm replication is drained, flip the directory entry, resume.
5. Keep the old rows until confident; rollback is flipping the entry back (with reverse replication if writes have happened).

Start with internal and small tenants. Leave the largest for when the tooling is boring.`,
  },
  {
    id: 'data-lsm',
    track: 'data',
    mode: 'explain',
    level: 3,
    minutes: 20,
    title: 'Two ways to build a storage engine',
    prompt: `Explain the difference between a B-tree storage engine (as in Postgres or InnoDB) and a log-structured merge-tree engine (as in RocksDB or Cassandra).

Trace what happens on a write and on a read in each. Then explain what each design is optimised for, what it pays for that, and how you would choose between them for a workload.`,
    rubric: [
      'B-tree write path: find the page holding the key and update it in place, with a write-ahead log for crash safety; writes land at random locations and may split pages.',
      'LSM write path: append to a write-ahead log and insert into an in-memory sorted table; when full it is flushed as an immutable sorted file; nothing on disk is modified in place, so disk writes are sequential.',
      'LSM read path: check the memtable, then possibly several on-disk files from newest to oldest, using Bloom filters and indexes to skip files that cannot contain the key; B-tree reads follow one root-to-leaf path.',
      'Compaction: background merging of sorted files to discard overwritten and deleted entries (tombstones) and bound the number of files a read must consult.',
      'Costs of LSM: write amplification from rewriting data during compaction, compaction competing with foreground work and causing latency spikes, and temporary extra space; costs of B-trees: random writes, fragmentation, and each update dirtying a whole page.',
      'Choice: LSM for write-heavy or ingest workloads and better compression; B-tree for read-heavy workloads, range scans and predictable latency; acknowledges it depends on measured behaviour.',
    ],
    reference: `**B-tree.** Data lives in fixed-size pages arranged as a balanced tree, sorted by key. A **write** descends to the right leaf, modifies the page in memory, and logs the change to the WAL; the dirty page is written back to its place on disk later. If the page is full it splits. Every key lives in exactly one place. A **read** follows one path from root to leaf: three or four pages, mostly cached. Range scans walk adjacent leaves.

**LSM-tree.** A **write** appends to the WAL and inserts into the memtable, a sorted in-memory structure. That is all: no disk seek. When the memtable fills, it is written out as an immutable sorted file (SSTable). Deletes are writes too: a tombstone. A **read** checks the memtable, then SSTables from newest to oldest, because any of them might hold the latest version. Each file has a Bloom filter ("definitely not here") and a sparse index, so most files are skipped without I/O.

**Compaction** merges SSTables in the background, dropping superseded versions and tombstones and keeping the number of files (levels) bounded. It is the heart of the design and its main cost.

**What each pays.**
- LSM: the same data is rewritten several times as it moves through levels (write amplification of 10× or more with levelled compaction). Compaction steals I/O and CPU; if it falls behind, reads slow and writes are throttled, hence latency spikes. Reads of absent keys and range scans touch more files.
- B-tree: writes are random I/O and each small change dirties a whole page; pages are typically partly empty (fragmentation), so more space is used. Write throughput is lower.

**What each buys.**
- LSM: very high write and ingest throughput, sequential I/O, and much better compression because files are immutable and sorted.
- B-tree: predictable read latency, efficient range scans, a mature transactional story with each key in one place for locking.

**Choosing.** Ingest-heavy, append-mostly, large datasets on disk (events, metrics, messaging): LSM. Read-heavy transactional workloads with many range queries and strict latency: B-tree. In between, measure with your own key distribution; compaction strategy matters as much as the engine family.`,
  },
]
