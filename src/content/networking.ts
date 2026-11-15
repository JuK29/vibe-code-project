import type { Task } from '../types'

export const networking: Task[] = [
  {
    id: 'net-url-to-page',
    track: 'networking',
    mode: 'explain',
    level: 1,
    minutes: 25,
    title: 'From the Enter key to the first byte',
    prompt: `You type https://shop.example.com into a browser that has never visited the site and press Enter.

Explain everything that happens on the network until the first byte of the response arrives. Go as deep as you can, in order, and count the round trips.`,
    rubric: [
      'DNS: the stub resolver asks a recursive resolver, which walks root, TLD and authoritative servers (or answers from cache); mentions caching and TTLs.',
      'Getting off the local network: the packet goes to the default gateway (found via ARP on the local segment), usually through NAT, and is routed hop by hop across networks that exchange routes with BGP.',
      'TCP: the three-way handshake (SYN, SYN-ACK, ACK) costs one round trip before any data, or notes that HTTP/3 uses QUIC over UDP and merges this with the TLS handshake.',
      'TLS: the client offers key shares and the server name (SNI); the server returns its certificate and proves possession of the key; the client validates the chain and hostname; TLS 1.3 takes one round trip; ALPN selects the HTTP version.',
      'HTTP: the request is sent on the encrypted connection; mentions what terminates it on the far side (CDN edge or load balancer in front of the application).',
      'Adds it up: roughly one round trip each for DNS, TCP, TLS and the request, so about 3 to 4 round trips to first byte on a cold start, and explains why connection reuse matters.',
    ],
    reference: `**1. DNS.** Browser and OS caches are empty, so the OS stub resolver sends a query (usually UDP port 53, or DoH) to the configured recursive resolver. If it has no cached answer it asks a root server, then the .com TLD servers, then example.com's authoritative servers, and caches the result for the record's TTL. The answer may be a CNAME to a CDN.

**2. Leaving the LAN.** The destination is not on the local subnet, so the host sends the packet to its default gateway, whose MAC address it learns via ARP. The home router rewrites the source address (NAT). Each router along the path forwards by longest-prefix match; between networks, those routes were learned via BGP.

**3. TCP.** SYN, SYN-ACK, ACK: one round trip. Both sides now have sequence numbers and windows.

**4. TLS 1.3.** ClientHello carries supported ciphers, a key share, SNI and ALPN. The server replies with its key share, certificate and a signature proving it holds the private key. The client verifies the chain to a trusted root, the hostname and validity. One round trip; keys are derived from the ephemeral exchange.

**5. HTTP.** The GET goes out with the client's Finished. It usually lands on a CDN or load balancer that terminates TLS and forwards to an origin over its own pooled connections.

**Total.** DNS + TCP + TLS + request ≈ 4 round trips cold. HTTP/3 folds TCP and TLS into one. A reused connection needs just one, which is why keep-alive and connection pooling matter so much.`,
  },
  {
    id: 'net-estimate-ttfb',
    track: 'networking',
    mode: 'estimate',
    level: 1,
    minutes: 15,
    title: 'Sydney to Frankfurt',
    prompt: `A user in Sydney calls your API, hosted in a single region in Frankfurt, over a brand-new HTTPS connection. Your server takes 20 ms to produce the response.

Estimate the time to first byte the user experiences. Show the reasoning from physical distance up. Then list what you could change to bring it down, roughly in order of impact.`,
    rubric: [
      'Starts from physics: about 16,000 to 17,000 km, and light in fibre travels at about 200,000 km/s (two thirds of c), giving 80 ms or more one way at best.',
      'Arrives at a realistic round-trip time of roughly 250 to 300 ms, acknowledging that real cable paths are longer than the great circle and add router and queuing delay.',
      'Counts round trips on a cold connection: TCP handshake, TLS 1.3 handshake, then request and response, so about three round trips plus DNS.',
      'Lands on a total of very roughly 0.8 to 1 second, and notices that the 20 ms of server time is noise.',
      'Proposes fixes that reduce round trips or distance: connection reuse, terminating TCP and TLS at a nearby edge, HTTP/3 and 0-RTT resumption, and serving from a closer region or cache.',
      'Ranks them and notes the main trade-off of the biggest lever (multi-region data is a consistency problem; edge termination still leaves one long round trip for uncached dynamic requests).',
    ],
    reference: `**Distance.** Sydney to Frankfurt is about 16,500 km as the crow flies. Light in fibre covers about 200 km per millisecond, so the theoretical one-way minimum is ~83 ms, ~165 ms round trip. Submarine cables do not follow great circles and every hop adds delay: real-world RTT is about 250 to 300 ms. Take 280 ms.

**Round trips, cold.**
- DNS: often answered by a nearby resolver cache; a few ms to tens of ms. If uncached, add a long round trip.
- TCP handshake: 1 RTT.
- TLS 1.3: 1 RTT.
- Request and response: 1 RTT + 20 ms.

≈ 3 × 280 + 20 ≈ 860 ms, call it 0.8 to 1 s. Server time is 2% of it.

**Levers, by impact.**
- **Reuse connections.** A warm connection is 1 RTT: ~300 ms. Free, if clients keep connections alive.
- **Terminate at the edge.** A CDN or anycast edge in Sydney completes TCP and TLS in ~10 ms and forwards over a warm backbone connection: ~300 ms even when cold.
- **Cache at the edge** what can be cached: tens of ms.
- **Move the compute or data closer** (a region in Asia-Pacific): tens of ms for everything, but now you own replication and consistency.
- **HTTP/3 with 0-RTT** shaves a handshake round trip for returning clients, with replay caveats for non-idempotent requests.

The lesson: at intercontinental distance, latency is round trips × distance. Optimise the count first, then the distance; server time last.`,
  },
  {
    id: 'net-tcp',
    track: 'networking',
    mode: 'explain',
    level: 2,
    minutes: 20,
    title: 'How TCP keeps its promises',
    prompt: `IP delivers packets with no guarantees: they can be lost, duplicated, or arrive out of order.

Explain how TCP builds a reliable, ordered byte stream on top of that. Then explain the difference between flow control and congestion control, which people routinely confuse. Finish with one situation where TCP's guarantees work against you.`,
    rubric: [
      'Reliability mechanics: every byte has a sequence number, the receiver sends cumulative acknowledgements, and the sender retransmits on a timeout derived from measured round-trip time or on three duplicate ACKs (fast retransmit).',
      'Ordering and duplicates: the receiver buffers out-of-order segments and uses sequence numbers to reassemble and discard duplicates before handing data to the application.',
      'Flow control protects the receiver: it advertises a receive window based on its free buffer, and the sender never has more unacknowledged data in flight than that.',
      'Congestion control protects the network: the sender keeps its own congestion window, grows it (slow start, then additive increase) and cuts it on signs of congestion; the amount in flight is limited by the smaller of the two windows.',
      'Knows that classic algorithms treat loss as the congestion signal (Reno, CUBIC) and that this misfires on lossy links, or mentions delay or rate-based approaches such as BBR.',
      'Gives a real downside: head-of-line blocking (one lost packet stalls everything behind it, which hurts multiplexed HTTP/2 streams and real-time media) and why QUIC or UDP is used instead.',
    ],
    reference: `**Reliability.** The handshake agrees initial sequence numbers. Each segment carries the sequence number of its first byte; the receiver ACKs the next byte it expects. The sender keeps unacknowledged data and retransmits when a timer (RTO, computed from smoothed RTT and its variance) fires, or sooner when three duplicate ACKs signal a hole. Selective ACKs tell the sender exactly which ranges arrived. The receiver reorders using sequence numbers and drops duplicates, so the application sees a clean byte stream. A checksum catches corruption.

**Flow control** is end to end and about the receiver's memory. Each ACK advertises a window: "I can take this many more bytes." A slow reader shrinks it to zero and the sender stops.

**Congestion control** is about the path in between, which never tells you its capacity. The sender maintains a congestion window: slow start doubles it every round trip until a threshold or loss, then congestion avoidance adds about one segment per round trip; on loss it backs off multiplicatively (AIMD). CUBIC is the common default; BBR instead models bottleneck bandwidth and RTT rather than waiting for loss. Actual sending is limited by min(receive window, congestion window).

**Where it hurts.** Strict ordering means one lost segment blocks delivery of everything after it, even unrelated data. HTTP/2 multiplexes many streams over one TCP connection, so one loss stalls all of them. Live audio and video would rather skip a late packet than wait. QUIC keeps reliability per stream over UDP to avoid exactly this.`,
  },
  {
    id: 'net-diagnose-502',
    track: 'networking',
    mode: 'diagnose',
    level: 2,
    minutes: 25,
    title: 'The 502s that come when it is quiet',
    prompt: `A Node.js service sits behind a cloud application load balancer. Since last week about 0.5% of requests fail with **502 Bad Gateway**. You have this to go on:

- The errors are 502, not 504. Failed requests fail in a few milliseconds.
- The application logs show no errors and no record of the failed requests at all.
- The failure rate is higher at night and on low-traffic endpoints, and almost zero during the daily peak.
- The load balancer log shows the failed requests were sent to healthy targets, on existing connections.
- No deploys coincide with the errors. CPU and memory are flat.
- The load balancer idle timeout is 60 seconds. Nobody has ever configured timeouts in the Node service.

What is going on? Give your hypotheses in order of likelihood, how you would confirm each, and the fix.`,
    rubric: [
      'Reads 502 versus 504 correctly: the load balancer reached the target but got an invalid response or a closed connection, as opposed to waiting and timing out; the millisecond failures and absent app logs fit a connection-level problem.',
      'Identifies the keep-alive idle timeout mismatch: the backend closes idle connections sooner (Node defaults to about 5 seconds) than the load balancer does (60 seconds), so the balancer sometimes reuses a connection the backend is closing at that moment and gets a reset.',
      'Explains why it shows up when traffic is low: connections sit idle long enough to hit the backend timeout; under load they are always busy.',
      'Offers at least one credible alternative and says why the evidence weighs against it (targets terminated without connection draining, a crash-looping process, connection tracking or port exhaustion).',
      'Describes how to confirm: compare the two timeouts, correlate failures with connection idle time, or capture packets on a target and see the FIN or RST race.',
      'Gives the fix: backend keep-alive timeout longer than the load balancer idle timeout (and headers timeout above that), and notes that retrying is only safe for idempotent requests.',
    ],
    reference: `**The diagnosis.** A keep-alive race. The load balancer holds a pool of connections to each target and reuses them. Node's HTTP server closes a connection after it has been idle for its keepAliveTimeout, 5 seconds by default. The balancer believes connections are good for 60 seconds. When a request arrives just as Node is closing an idle connection, the balancer writes into a socket the other side has closed, receives a RST, and has nothing to return but 502.

**Why the evidence fits.** 502 means "bad response from upstream", not "no response in time" (504). It fails in milliseconds because nothing waits. The app never logs it because the request never reached application code. It happens at night because only then do connections sit idle for more than 5 seconds; at peak, every connection is reused within milliseconds.

**Alternatives.** Targets being replaced without deregistration delay would also cause resets, but those correlate with deploys or scaling events. A crashing process would show restarts and health-check flaps. Port or conntrack exhaustion gets worse under load, not better.

**Confirm.** Check the effective keepAliveTimeout. In the balancer's logs, look at failed requests' target connection age or the error reason. A packet capture on a target shows FIN from Node followed by a request and a RST.

**Fix.** Set the server's keepAliveTimeout above the balancer's idle timeout (for example 65 s) and headersTimeout a little higher still. The rule in general: the side that receives requests must outwait the side that sends them. Balancer retries hide this for GETs but are unsafe for non-idempotent requests.`,
  },
  {
    id: 'net-dns-migration',
    track: 'networking',
    mode: 'diagnose',
    level: 2,
    minutes: 20,
    title: 'The DNS change that would not take',
    prompt: `You moved api.example.com to a new load balancer by changing its A record. The record's TTL is 300 seconds. You then shut down the old load balancer after 10 minutes.

For the next several hours a small but steady share of clients, including some of your own backend services, kept failing with connection errors to the old IP address.

Explain every reason this can happen. Then write the plan you should have followed.`,
    rubric: [
      'Layers of caching: recursive resolvers, the operating system, browsers and language runtimes each cache independently, and some never re-resolve by default or clamp short TTLs upward.',
      'Long-lived connections: clients and connection pools holding keep-alive connections to the old address never look at DNS again until the connection breaks.',
      'Application behaviour: services that resolve once at startup, or HTTP clients that pin the resolved address, keep using it until restarted.',
      'The plan lowers the TTL in advance, at least one old-TTL period before the change, so the long TTL has aged out everywhere before the switch.',
      'The plan keeps the old endpoint serving (or forwarding) until its traffic has measurably drained, rather than for a fixed time, and can shift traffic gradually with weighted records.',
      'Includes a rollback path and an explicit acknowledgement that you cannot flush other people\'s caches, so the old path must stay valid.',
    ],
    reference: `**Why clients lingered.**
- **TTL is a request, not a guarantee.** Some ISP and corporate resolvers enforce a minimum TTL. Browsers keep their own cache. Some runtimes cache successful lookups for a long time or for the life of the process unless configured otherwise.
- **Connections outlive lookups.** DNS is consulted when a connection is opened. A pool of keep-alive connections to the old load balancer kept working for as long as the old LB was up, and only failed when it was shut down, at which point those clients had to reconnect and some were still holding the stale address.
- **Resolve-once clients.** Services that resolve at startup, or sidecars and proxies with static upstream resolution, need a restart or reload.
- If the old TTL had been long before a recent edit, caches may still be holding the earlier, longer-lived answer.

**The plan.**
1. Days ahead, lower the TTL (for example to 60 s) and wait at least the old TTL.
2. Bring up the new LB and test it directly by IP or via a separate hostname.
3. Shift with weighted records: 5%, 25%, 100%, watching error rates.
4. Keep the old LB fully functional. Watch its request count fall. Long-lived connections can be nudged by having the old LB close connections gracefully (connection draining, or a max connection age).
5. Decommission only when traffic on the old LB has been near zero for a period longer than any plausible cache, days not minutes.
6. Rollback at any step is flipping the weights back, which works because the old path is still alive.
7. Afterwards, raise the TTL again, and fix internal clients that do not re-resolve.`,
  },
  {
    id: 'net-tls',
    track: 'networking',
    mode: 'explain',
    level: 2,
    minutes: 20,
    title: 'What TLS actually proves',
    prompt: `Explain the TLS 1.3 handshake to an engineer who uses HTTPS every day and has never looked inside it.

Make clear which part of the handshake gives you each of: confidentiality, integrity, and authenticity of the server. Then describe concretely what an attacker on the network can do when a client disables certificate verification "just to make it work".`,
    rubric: [
      'Key exchange: client and server exchange ephemeral Diffie-Hellman key shares in the hello messages and derive the same secret without ever sending it, which is where confidentiality comes from.',
      'Forward secrecy: because the key shares are ephemeral, later theft of the server\'s private key does not decrypt recorded past traffic.',
      'Authentication: the server sends a certificate binding its public key to its name, and signs the handshake transcript with the matching private key to prove possession.',
      'Validation: the client checks the signature chain up to a root it already trusts, that the name matches the host it asked for, and validity dates (and possibly revocation).',
      'Integrity: application data is protected with authenticated encryption (AEAD), so any tampering is detected, and the Finished messages protect the handshake itself from modification.',
      'Without verification: an on-path attacker completes the handshake with their own key and certificate, relays to the real server, and reads and alters everything, while the connection still appears encrypted.',
    ],
    reference: `**The handshake, in one round trip.**
- **ClientHello:** supported cipher suites, an ephemeral (EC)DHE key share, the server name (SNI), and ALPN protocols.
- **ServerHello:** the server's key share. Both sides can now compute the same shared secret; everything after this is encrypted.
- **Certificate + CertificateVerify:** the server's certificate chain and a signature over the handshake transcript made with the certificate's private key.
- **Finished** (both directions): a MAC over the whole transcript, proving nobody altered the negotiation.

**Which property comes from where.**
- **Confidentiality:** the ephemeral Diffie-Hellman exchange. An eavesdropper sees both public shares and cannot derive the secret. Ephemeral keys give forward secrecy.
- **Integrity:** records are encrypted with an AEAD cipher (AES-GCM, ChaCha20-Poly1305); a flipped bit fails authentication.
- **Authenticity:** the certificate says "this public key belongs to shop.example.com", vouched for by a CA chain ending in a root in the client's trust store; CertificateVerify proves the server holds the private key right now. The client must check the chain, the hostname and the dates.

**Encryption without authentication is a private conversation with a stranger.** If verification is off, an attacker who can sit on the path (shared Wi-Fi, a compromised router, DNS or BGP hijack) answers the ClientHello themselves with any certificate, opens their own TLS connection to the real server, and proxies. Both legs are encrypted; the attacker sees and can rewrite everything, including credentials and tokens. Nothing in the client logs looks wrong. 0-RTT resumption deserves a mention as the one place TLS 1.3 trades safety (replay) for speed.`,
  },
  {
    id: 'net-grpc-lb',
    track: 'networking',
    mode: 'decide',
    level: 2,
    minutes: 20,
    title: 'Why the new pods get no traffic',
    prompt: `Your services talk gRPC to each other inside a Kubernetes cluster, through ordinary ClusterIP Services. Under load, the autoscaler adds pods to a backend, but the new pods sit almost idle while the old ones stay overloaded.

Explain why this happens. Then lay out the options for fixing it and recommend one, with the trade-offs.`,
    rubric: [
      'Root cause: a ClusterIP Service balances at layer 4, per connection, when the connection is opened; it never looks at individual requests.',
      'gRPC runs on HTTP/2, which multiplexes many requests over one long-lived connection, so each client stays pinned to the backend it first connected to and new pods only receive new connections.',
      'Option: a layer 7 proxy or service mesh (for example Envoy sidecars) that balances per request, with its costs: an extra hop, resource overhead and operational complexity.',
      'Option: client-side load balancing using a headless Service or xDS so the client holds a connection to every backend and picks per request, with its costs: logic in every client and language, and reacting to endpoint changes.',
      'Option: capping connection age on the server so clients reconnect periodically; cheap, but only approximates balance and must be done gracefully.',
      'Makes a recommendation that fits a stated context, and mentions what else request-level balancing gives or needs (health checking, outlier detection, retries, observability).',
    ],
    reference: `**Why.** kube-proxy implements a ClusterIP as connection-level NAT: when a TCP connection opens, it picks a backend, and every packet on that connection goes there. HTTP/1.1 clients open many short-ish connections, so this spreads load well enough. gRPC opens one HTTP/2 connection and multiplexes thousands of requests over it for hours. Balancing happened once, at connect time. New pods are only chosen by clients that connect after they appear, and existing clients never reconnect.

**Options.**
- **Max connection age.** Configure the server keepalive to close connections after, say, a few minutes with a grace period. Clients reconnect and are redistributed. One setting, no new components; balance is coarse and uneven for a while after scaling, and with few clients it stays lumpy.
- **Client-side balancing.** Headless Service so DNS returns all pod IPs; gRPC's round_robin policy keeps a subchannel to each. Per-request balance with no extra hop. But DNS re-resolution is slow to notice new pods unless combined with connection age or an xDS control plane, and every client in every language must be configured right.
- **L7 proxy / mesh.** Envoy or a mesh sidecar terminates HTTP/2 and balances per request, with health checks, outlier ejection, retries, mTLS and uniform metrics. The cost is latency and CPU per hop and a significant piece of infrastructure to run and upgrade.

**Recommendation.** With a handful of services and one or two languages: headless Service + round_robin + a max connection age so endpoint changes are picked up. Adopt a mesh when you want its other features across many teams; it is too much machinery to buy for load balancing alone.`,
  },
  {
    id: 'net-vpc',
    track: 'networking',
    mode: 'design',
    level: 2,
    minutes: 25,
    title: 'Lay out the network',
    prompt: `You are putting a classic three-tier web application (load balancer, application servers, relational database) into a new cloud VPC, in one region across three availability zones. The app calls a few third-party APIs on the internet. A second VPC and an office network will be connected later.

Design the network: address ranges, subnets, routing, what is reachable from where, and how engineers get in to debug. Explain the reasoning, not just the layout.`,
    rubric: [
      'Address plan: a private range sized for growth and chosen not to overlap with the networks to be connected later, divided into per-tier, per-zone subnets with spare space.',
      'Public versus private: only the load balancers (and NAT gateways) sit in subnets with a route to the internet gateway; application servers and the database have no public addresses.',
      'Outbound access: private subnets reach the internet through NAT gateways, ideally one per zone so a zone failure does not cut egress for the others, and notes the cost.',
      'Traffic control by tier: security groups that reference each other (balancer to app on the app port, app to database on the database port, nothing else), and knows that security groups are stateful while network ACLs are stateless.',
      'Database isolation and resilience: database subnets with no internet route at all, and a subnet in each zone so the database can fail over.',
      'Operator access without public SSH: a session manager, VPN or tightly restricted bastion, and private endpoints for cloud service traffic where sensible.',
    ],
    reference: `**Addresses.** Take a /16 from private space, say 10.20.0.0/16, after checking it does not collide with the office (often 10.0.0.0/16 or 192.168.x) or the future peer VPC: overlapping ranges cannot be routed between and are painful to fix later. Carve /20s: three public, three app, three data, one per zone, leaving most of the /16 free.

**Routing.**
- Public subnets: default route to the internet gateway. Contents: the load balancer nodes and NAT gateways only.
- App subnets: default route to the NAT gateway in the same zone. Instances can call third-party APIs; nothing can initiate a connection to them from outside.
- Data subnets: no default route. The database has no business talking to the internet.

One NAT gateway per zone costs more than one shared, but a shared one makes its zone a single point of failure for all egress and adds cross-zone data charges. If third parties allowlist your IPs, the NAT gateways' static addresses are what you give them.

**Filtering.** Security groups are stateful and can name other groups: LB group accepts 443 from the world; app group accepts the app port only from the LB group; DB group accepts 5432 only from the app group. NACLs are stateless subnet-level filters; leave them open or use them for coarse denies.

**Access.** No port 22 from the internet. Use the cloud's session manager or a VPN into a small admin subnet, with access logged. Add gateway or interface endpoints for object storage and other cloud APIs so that traffic stays private and off the NAT bill.

**Resilience.** Every tier in three zones; database primary in one with a standby in another.`,
  },
]
