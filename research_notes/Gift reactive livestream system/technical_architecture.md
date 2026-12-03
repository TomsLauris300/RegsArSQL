# Technical Architecture: Gift-Reactive Livestream System (TikTok LIVE + YouTube Live)

Research date: 2026-12-03. Network note: in this research session, several primary hosts could not be reached (eulerstream.com, ttlc.docs.isaackogan.com, developers.google.com, unpkg.com, and the GitHub API). Where that happened, findings come from search-result extracts of those pages, from GitHub pages, or from the npm/PyPI registries. Re-verify items marked "unverified" before building.

## 1. TikTok LIVE gift event sources (unofficial libraries, Euler Stream, official APIs)

### Takeaway
TikTok has no official public API for reading LIVE gifts. Every practical source reverse-engineers TikTok's Webcast protocol, and the open-source libraries depend on Euler Stream's signing service, which is free with community limits or $50/month for the Business plan. Gift events carry giftId, repeatCount, repeatEnd and giftType, plus diamond cost when extended gift info is enabled. Streaks must be handled by waiting for `repeatEnd`, or by showing a provisional reaction.

### Cited Findings
**Official API status**
- Euler Stream's README says "TikTok does not offer an official public API for reading LIVE stream interaction data (chats, gifts, likes) in real time." It calls itself an independent, unofficial third party. — [eulerstream/euler-api-sdk](https://github.com/eulerstream/euler-api-sdk)
- TikTok for Developers' changelog (last updated August 19, 2026) shows recent work on the Data Portability API, comments, Research Tools and TikTok GO. It has no LIVE events, chat or gift API. — [TikTok for Developers changelog](https://developers.tiktok.com/docs/en/changelog)
- TikTok's developer guidelines reserve the right to deprecate APIs and SDKs. — [TikTok Developer Guidelines](https://developers.tiktok.com/docs/en/our-guidelines-developer-guidelines)

**TikTokLive (Python, isaackogan)**
- Latest version is 7.0.1, released 2026-09-10. It requires Python 3.10 or later. The license is listed as "Other/Proprietary", described as a modified AGPL-3.0. — [PyPI TikTokLive](https://pypi.org/project/TikTokLive/)
- Streakable gifts fire repeated GiftEvents with a rising `event.repeat_count`. The final event has `event.repeat_end == 1`. `event.streaking` filters out the intermediate events, and `gift.type == 1` marks a streakable gift. With `fetch_gift_info=True`, gift metadata for the room is fetched on connect and cached in `client.gift_info`. — [GitHub isaackogan/TikTokLive](https://github.com/isaackogan/TikTokLive)
- Requests are signed by `tiktok_sign_url`, which defaults to Euler Stream and can be replaced with your own signer. `tiktok_sign_api_key` raises the free community limits. — [GitHub isaackogan/TikTokLive](https://github.com/isaackogan/TikTokLive)
- The README says it is "not a production-ready API" because it is a reverse-engineering project, and it recommends Euler Stream's WebSocket API for production. It only emits events whose protos exist in the v3 schema. — [GitHub isaackogan/TikTokLive](https://github.com/isaackogan/TikTokLive)

**TikTok-Live-Connector (Node, zerodytrash)**
- The npm package `tiktok-live-connector` is at 2.5.0, published 2026-09-16, under AGPL-3.0-only. Earlier releases were 2.4.2 (2026-07-16), 2.4.3 (2026-07-22) and 2.4.4 (2026-08-18), so it releases roughly monthly. — npm registry (`npm view tiktok-live-connector`), [npm page](https://npmjs.com/package/tiktok-live-connector)
- From the 2.5.0 README: "Users have the capability to send gifts in a streak. This increases the `repeatCount` value until the user terminates the streak... after the end of the streak, another gift event is triggered, which signals the end of the streak via `repeatEnd: true`. This applies only to gifts with `giftType: 1`. ... even if the user sends a `giftType: 1` gift only once, you will receive the event twice." The example reads `data.giftId`, `data.repeatCount`, `data.repeatEnd`, `data.giftDetails.giftType`, `data.giftDetails.giftName`, `data.user.uniqueId` and `data.user.nickname`. The `enableExtendedGiftInfo` option adds an `extendedGiftInfo` attribute with the gift name, cost and images. — tiktok-live-connector 2.5.0 README (npm tarball); also [GitHub zerodytrash/TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector)
- The README FAQ says reading a public livestream needs no credentials, cookies or app registration. Connecting does need a signed WebSocket token from Euler Stream, which has free community limits that an API key raises. — tiktok-live-connector 2.5.0 README
- Signing goes through `@eulerstream/euler-api-sdk`, and `SignConfig` is read only once, when the client is created. The README warns against shipping a raw key in client code, and says to mint short-lived JWTs on a server instead. `authenticateWs` sends session credentials to the third-party signer. TikTok can change the Webcast protocol without notice. — [GitHub zerodytrash/TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector)

**Euler Stream (signing service + managed WebSocket)**
- Tiers: Community is free with no time limit, Business is $50/month with a 48-hour trial, and Enterprise is custom-priced. Paid add-ons include premium webcast routes, priority requests, signature routes, CAPTCHA routes and ranking catalog routes. — [eulerstream/euler-api-sdk README](https://github.com/eulerstream/euler-api-sdk)
- Limits: cloud WebSockets are 25 (Community), 100 (Business) and 1,500+ (Enterprise). LIVE alerts are 5, 50 and 1,000+. Daily requests are 2,500, 10,000 and 250,000+. — [eulerstream/euler-api-sdk README](https://github.com/eulerstream/euler-api-sdk)
- Euler offers a managed WebSocket that forwards events (chat, gifts, likes, follows, shares, viewers, PK battles) by @username, REST routes, a signing API, and LIVE Alerts delivered to an HTTP endpoint (webhooks). — [euler-api-sdk](https://github.com/eulerstream/euler-api-sdk); [tik.tools comparison (competitor, treat with caution)](https://tik.tools/compare/eulerstream)
- A competitor comparison says Euler's plan rate limits can change without notice and its add-on prices are not shown publicly. — [tik.tools vs Euler Stream](https://tik.tools/compare/eulerstream) (competitor marketing)
- Alternative managed vendors: tik.tools has a sandbox of 5,000 requests/day and 3 concurrent WebSockets, plus signed webhooks on paid plans. There are also a PyPI `tiktok-live-api` package and an Apify actor. — [tik.tools WebSocket](https://tik.tools/websocket), [PyPI tiktok-live-api](https://pypi.org/project/tiktok-live-api/1.8.3/), [Apify actor](https://apify.com/tiktools/tiktok-live-api)

### Inferences
- **Mapping gift size:** use `diamondCount × repeatCount` from extendedGiftInfo / gift_info as the "size" metric. Fire a provisional reaction on the first streak event, then a final, size-matched reaction on `repeatEnd`. For non-streakable gifts (giftType != 1), act right away.
- **ToS:** reading through reverse-engineered endpoints is unsanctioned by TikTok. The risk falls mainly on the reader, for example IP blocking or forced breakage. It is lower when reading only, without logging in, because no account is exposed. Using `authenticateWs` or sending chat exposes the account's session.
- **Reliability:** each library releases roughly monthly, which suggests frequent protocol churn. A production design should allow swapping the event source (library ↔ Euler managed WS ↔ TikFinity) behind one internal event schema.
- TikTokLiveJava and TikTokLiveSharp follow the same pattern: ports of the same reverse-engineered protocol that also depend on a signing server.

### Gaps
- Euler Stream's pricing page and docs (eulerstream.com) were unreachable from this session. Plan figures come from the SDK README.
- TikTokLiveJava (jwdeveloper) and TikTokLiveSharp: current versions, licenses and maintenance status were not verified because the GitHub API was blocked.
- I found no evidence of a partner-only TikTok LIVE events API. I could not rule one out.
- Documented incidents of TikTok blocking or banning Webcast readers were not found in this session.

## 2. YouTube Live gift / Super Chat event sources

### Takeaway
YouTube does officially expose paid events through the Live Streaming API's `liveChatMessages`: superChatEvent, superStickerEvent, membership gifting, and since the Jewels rollout, `giftEvent` with a `jewelsAmount`. The newer `liveChatMessages.streamList` server-streaming (gRPC) method pushes messages with low latency at 5 quota units per call, instead of repeated polling against a 10,000-unit daily default.

### Cited Findings
- `giftEvent` means "A user has redeemed Jewels for a gift". The sender is in `snippet.authorChannelId`, and the current reference gives the amount as `snippet.giftDetails.jewelsAmount`. An older cached copy showed `snippet.giftEventDetails.giftMetadata.jewelsAmount`, so verify the path. "For giftEvents, the same ID may be reused to update the combo count." — [YouTube LiveChatMessages reference](https://developers.google.com/youtube/v3/live/docs/liveChatMessages) (via search extract; direct fetch blocked)
- Community projects report `giftDetails` fields: jewelsAmount, giftName, giftUrl, giftDuration, hasVisualEffect, comboCount, altText. Gifts (Jewels) exist only for eligible channels and countries. — [egdev6/antena issue #288](https://github.com/egdev6/antena/issues/288), [issue #138](https://github.com/egdev6/antena/issues/138), [muxable/rtchat PR #1582](https://github.com/muxable/rtchat/pull/1582), [TownCrier issue #94](https://github.com/mrpoundsign/TownCrier/issues/94)
- `streamList` "establishes a server-streaming connection" and pushes messages as soon as they are available. It is described as the most efficient way to consume chat. Each response carries a `nextPageToken` for resuming after a disconnect, and the first request without a token returns only recent events. The quota cost is 5 units. Clients are generated from `stream_list.proto` (gRPC for C++, Java, Python, Go and Node.js), and the demo can authenticate with an OAuth token or an API key. — [streamList reference](https://developers.google.com/youtube/data/live/reference/rest/v3/liveChatMessages/streamList), [Streaming Live Chat guide](https://developers.google.com/youtube/v3/live/streaming-live-chat)
- `liveChatMessages.list` costs 5 units per call and returns `pollingIntervalMillis`. Polling too fast returns RESOURCE_EXHAUSTED. The default project quota is 10,000 units/day across most endpoints, resetting at midnight PT. — [liveChatMessages.list](https://developers.google.com/youtube/data/live/reference/rest/v3/liveChatMessages/list), [Quota cost calculator](https://developers.google.com/youtube/v3/determine_quota_cost)
- The `liveChatId` comes from the broadcast's `snippet.liveChatId`. — [streamList reference](https://developers.google.com/youtube/data/live/reference/rest/v3/liveChatMessages/streamList)

### Inferences
- At 5 units per poll and 10,000/day, that is about 2,000 polls/day. Polling every 5 s works out to about 720 polls/hour, which uses the quota in under 3 hours. streamList, one long-lived call costing 5 units with a reconnect after each drop, removes that limit for long streams. Use streamList as the primary source.
- Gift "size" mapping: Super Chat `amountMicros` + currency (normalize to USD), Super Sticker amount, `giftEvent.jewelsAmount × comboCount`, and membership-gift count. Combos reuse the message ID, so de-duplicate by ID and take the latest comboCount, similar to TikTok streaks.
- Unofficial scrapers (pytchat, chat-downloader, InnerTube parsers) avoid quota but can break, and pytchat has been widely reported as unmaintained. The official API is now good enough that scrapers are only needed as a fallback.

### Gaps
- The exact Super Chat / Super Sticker / membershipGifting field names were not re-fetched (developers.google.com was blocked). Field names: superChatDetails.amountMicros / currency / tier; superStickerDetails; membershipGiftingDetails.giftMembershipsCount. These come from prior knowledge and are unverified for late 2026.
- pytchat and chat-downloader: current maintenance and versions were not verified.
- The YouTube revision-history entry date for `giftEvent` was not retrieved.

## 3. Aggregators (Streamer.bot, TikFinity, Social Stream Ninja, Restream, StreamElements)

### Takeaway
TikFinity is the most practical aggregator for TikTok and has a local WebSocket (default port 21213, per a third-party source) plus a Streamer.bot integration. Streamer.bot itself has no native TikTok support. Euler Stream and tik.tools provide webhooks. Social Stream Ninja publishes an event reference. None of these replaces a direct library for custom code, but each can be a fallback event source.

### Cited Findings
- TikFinity triggers Streamer.bot actions through Streamer.bot's WebSocket Server. User details such as the username are passed as placeholders. — [TikFinity Streamer.bot Integration](https://tikfinity.zerody.one/streamerbot-integration)
- Streamer.bot's FAQ lists TikTok API support as unknown and points to the TikFinity integration. — [Streamer.bot Platform Support](https://docs.streamer.bot/faq/platform-support)
- SBfinity, a third-party browser bridge, exposes TikTok events as Streamer.bot custom triggers. — [SBfinity](https://rexbordz.notion.site/SBfinity-241088f4f93e80028773ff595fa0d5fa)
- Vfinity connects to TikFinity's local WebSocket server, which defaults to port 21213. — [Vfinity devlog](https://soursama.itch.io/vfinity/devlog/1313820/tutorial)
- Social Stream Ninja publishes an event reference that includes YouTube events. — [Social Stream Ninja Event Reference](https://socialstream.ninja/docs/event-reference.html)
- Euler Stream LIVE Alerts deliver to an HTTP endpoint, and tik.tools offers signed webhooks on paid plans. — [euler-api-sdk](https://github.com/eulerstream/euler-api-sdk), [tik.tools](https://tik.tools/websocket)

### Inferences
- TikFinity is made by the same author (zerody) as TikTok-Live-Connector, so it likely shares the same protocol layer and the same breakage risk.
- Restream and StreamElements are mainly useful for multistreaming and alerts. I found no evidence they expose TikTok gift events to custom code.

### Gaps
- The TikFinity WebSocket payload schema was not documented in sources found.
- Restream and StreamElements: TikTok/YouTube gift event APIs or webhooks were not verified.
- Social Stream Ninja: the TikTok gift payload and API/WebSocket output were not confirmed in this session.

## 4. Playback & output stack (OBS + obs-websocket, browser overlay, headless ffmpeg/Liquidsoap), queueing, and seamless switching

### Takeaway
There are three viable stacks:
- **(A) OBS + obs-websocket v5** (Media Source + TriggerMediaInputAction/RESTART + MediaInputPlaybackEnded events). This is simplest and visually robust, but needs a desktop or GPU VM.
- **(B) OBS (or headless Chromium) Browser Source overlay.** A local web server plus a WebSocket pushes events to an HTML `<video>` player. This gives the most control over queueing and seamless crossfades with no black frames, because the next clip can be preloaded.
- **(C) Fully headless Liquidsoap/ffmpeg → RTMP.** This is cheapest to run in the cloud, using `request.queue` with a `fallback` to a loop and `track_sensitive=false` for instant interrupts.

### Cited Findings
- obs-websocket v5 uses RPC version 1. `SetCurrentProgramScene` takes sceneName/sceneUuid. The `ObsMediaInputAction` enum is NONE, PLAY, PAUSE, STOP, RESTART, NEXT, PREVIOUS. `MediaInputPlaybackStarted` and `MediaInputPlaybackEnded` carry inputName/inputUuid, sit in the `MediaInputs` subscription (1<<8), and are not high-volume, so they are included in `All`. These were added in v5.0.0. — [obs-websocket protocol.md](https://raw.githubusercontent.com/obsproject/obs-websocket/refs/heads/master/docs/generated/protocol.md)
- The JS client `obs-websocket-js` is at 5.0.8 on npm. — npm registry (`npm view obs-websocket-js version`)
- Liquidsoap: a `fallback([request.queue(id="request"), ...])` plays the first available source. Request queues "might often be empty," so they need a fallback beneath them. `track_sensitive=false` means "I do not need to wait for a boundary": a queued item interrupts at once, with a fade. — [Liquidsoap cookbook](https://www.liquidsoap.info/doc-dev/cookbook.html), [Source composition](https://www.liquidsoap.info/doc-dev/composition.html)
- RTMP out of Liquidsoap: `output.url(url="rtmp://host/app/instance", enc, s)` with an FLV encoder to services such as YouTube. — [Liquidsoap 2.2 cookbook](https://www.liquidsoap.info/doc-2.2.0/cookbook.html)
- Liquidsoap 2.4.2 is packaged (Debian and opam). — [Debian sources liquidsoap 2.4.2](https://sources.debian.org/src/liquidsoap/2.4.2-1/doc/content/cookbook.md), [opam CHANGES 2.4.2](https://ocaml.org/p/liquidsoap/2.4.2/CHANGES.html)

### Inferences
- **Seamless switching:**
  - In OBS, keep the loop video always playing on a lower layer and put the reaction Media Source on top (hidden). On an event, set `local_file` with SetInputSettings, enable the item, and send RESTART. On MediaInputPlaybackEnded, hide it. The loop never stops, so there are no black frames.
  - In a browser overlay, use two stacked `<video>` elements: preload the next clip, and on `canplaythrough` swap opacity or crossfade.
  - In headless ffmpeg, avoid restarting the encoder process per clip, because that disconnects RTMP. Keep a persistent mixer (Liquidsoap, GStreamer `input-selector`, or ffmpeg fed by a constant-framerate pipe) and pre-transcode every clip to identical codec, resolution, fps, sample rate and pixel format.
- **Queue logic (platform-agnostic):**
  - Normalize all events to `{platform, user, value_usd_or_diamonds, gift_id, streak_id, final}`.
  - Coalesce streaks by `(user, gift_id)` until repeatEnd or comboCount is stable, with a timeout of about 3–5 s as a safety net.
  - Bucket the value into tiers, each mapped to a clip set.
  - Use a priority queue (higher tier first, FIFO within a tier) and a max queue length, merging small gifts into a "combo" clip when the backlog grows.
  - Allow interrupts only when the new tier is at least 2 tiers above the current clip.
  - Use a cooldown and dedupe by event/message ID, because YouTube reuses IDs for combos and the libraries can re-emit events on reconnect.

### Gaps
- obs-websocket default port (4455), the SetInputSettings / SetSceneItemEnabled signatures, and the latest obs-websocket / OBS release numbers were not confirmed. The protocol doc was truncated, and the GitHub API was blocked.
- GStreamer-specific seamless-switch references were not gathered.

## 5. Cloud hosting, vertical encoding settings for TikTok, multistreaming

### Takeaway
Output 1080x1920 portrait H.264 CBR at roughly 2.5–6 Mbps, 30 fps (60 optional), with a 2-second keyframe interval. TikTok RTMP or stream-key access is gated: generally 18+ and 1,000+ followers, and not guaranteed. Multistreaming means either one encode sent to Restream or a self-hosted relay, or two RTMP outputs from Liquidsoap/ffmpeg/OBS. YouTube accepts vertical streams too.

### Cited Findings
- Bitrate guidance for 1080x1920 varies: 4,000–6,000 kbps CBR in one guide, 2,500–4,000 kbps in another ("TikTok does not benefit from higher bitrates"), and 3,500–6,000 kbps in a third. Guides agree on a 2-second keyframe interval, and one says 0/Auto can desync audio on TikTok. NVENC H.264 or x264 at 30 fps. — [obs-versions TikTok guide](https://obs-versions.com/blog/obs-tiktok-live-streaming-guide), [Evetech guide](https://evezone.evetech.co.za/game-desk/best-obs-settings-for-tiktok-live-streaming-in-sa-2026), [livepush TikTok stream key](https://livepush.io/blog/tiktok-stream-key/)
- Restream recommends 1080p (minimum 720p) and 60 fps (minimum 30) for TikTok. — [Restream: stream to TikTok](https://support.restream.io/en/articles/6721574-stream-to-tikto)
- Use a portrait canvas, since a landscape feed may appear black or cropped. TikTok's RTMP ingest URL changes periodically, so copy it fresh each session. — [livepush](https://livepush.io/blog/tiktok-stream-key/), [obs-versions guide](https://obs-versions.com/blog/obs-tiktok-live-streaming-guide)
- Access: typically 18+ and 1,000 followers, and stream keys are "not available to all TikTok accounts". You may need a TikTok-approved agency, and TikTok has not published official RTMP guidelines. LIVE Studio starts as a 14-day trial and is renewed for 180 days if you go LIVE more than 25 minutes at least twice. — [OneStream](https://onestream.live/blog/how-to-get-live-access-on-tiktok/), [Restream follower requirements](https://restream.io/learn/platforms/how-many-followers-do-you-need-to-go-live-on-tiktok/), [Dacast 2026](https://www.dacast.com/blog/how-to-live-stream-on-tik-tok/)
- YouTube's encoder settings reference is the canonical source for YouTube bitrates. — [YouTube Help 2853702](https://support.google.com/youtube/answer/2853702)

### Inferences
- **Headless cloud (Liquidsoap/ffmpeg, pre-transcoded clips):** a 1080x1920@30 x264 `veryfast` encode at about 4–6 Mbps fits on about 4 vCPU. Two separate encodes, or a higher-preset encode, may need 8 vCPU. A GPU (NVENC) is only needed for OBS or browser-source rendering, or for several simultaneous encodes.
- The cheapest multistream is a single encode with `-f tee` (or two `output.url` from one encoded source) to TikTok and YouTube RTMP. This needs no re-encode and no Restream fee. Upload bandwidth is about 2× bitrate.
- Running on a VPS changes the source IP. TikTok may scrutinize automated or unattended streams ("unoriginal / pre-recorded content" policies), which is a policy risk for loop-video streams. Have the policy researcher verify.

### Gaps
- Official TikTok encoder specs were not found.
- Concrete 2026 VPS/GPU prices (Hetzner, OVH, AWS g4dn/g5, Vast.ai) were not collected in this session.
- Restream's 2026 plan pricing for TikTok + YouTube multistreaming was not collected.

## 6. End-to-end latency (gift → event → playback → viewer sees it)

### Takeaway
End-to-end latency is dominated by platform playback latency, not detection. The event arrives in about 0.3–2 s on the TikTok WebSocket, or near-instant on YouTube streamList (polling adds up to `pollingIntervalMillis`, often several seconds). Clip start is under 0.5 s locally. Viewer delay on YouTube is under 5 s at ultra-low latency and under 10 s at low latency. TikTok's figure is undocumented, commonly a few seconds. Expect roughly 3–10 s total from gift to the viewer seeing the reaction.

### Cited Findings
- YouTube: ultra-low latency is "less than five seconds" for most viewers, and low latency is under 10 s. Ultra-low latency limits some features. — [YouTube Help: Understand live streaming latency](https://support.google.com/youtube/answer/7444635?hl=en)
- streamList pushes messages "as soon as they are available", while list must wait `pollingIntervalMillis` between polls. — [YouTube Streaming Live Chat](https://developers.google.com/youtube/v3/live/streaming-live-chat)
- Generic RTMP-based ultra-low modes: about 5–10 s in one third-party guide. — [Uscreen latency modes](https://help.uscreen.tv/en/articles/5544005-live-stream-latency-modes)

### Inferences
- **Latency budget:**
  - TikTok WS event: under 1–2 s.
  - Streak finalization: if you wait for repeatEnd, add a few seconds. Mitigate with a provisional reaction.
  - Queue wait: variable.
  - Encoder buffer plus a 2-second GOP: about 1–2 s.
  - Platform playback: about 2–8 s.
- The gifter usually sees the reaction about 4–10 s after tapping.

### Gaps
- No measured or official TikTok LIVE viewer latency figure was found.
- No measured event-delivery latency for TikTokLive or TikTok-Live-Connector or Euler was found.

## 7. Recommended architecture and open-source building blocks

### Takeaway
**Recommended:** a single "gift-router" service (Node or Python) with pluggable event adapters:
- TikTok: TikTok-Live-Connector or TikTokLive using an Euler API key, with Euler managed WS/webhooks as a hot fallback.
- YouTube: official `streamList` gRPC, with `list` polling as a fallback.

The adapters normalize events, coalesce streaks/combos, map value to tier, and feed a priority queue. Choose an output by deployment:
- **Desktop/creator PC:** OBS with obs-websocket (or a Browser Source overlay) for the video switching.
- **Unattended cloud:** a headless Liquidsoap (or ffmpeg/GStreamer) mixer with a looping fallback and a `request.queue` for reaction clips, sending one encode via tee to TikTok RTMP and YouTube RTMP.

### Cited Findings (building blocks, license, version)
- TikTok-Live-Connector (Node): 2.5.0 (2026-09-16), AGPL-3.0-only. — [npm](https://npmjs.com/package/tiktok-live-connector), [GitHub](https://github.com/zerodytrash/TikTok-Live-Connector)
- TikTokLive (Python): 7.0.1 (2026-09-10), modified AGPL-3.0. — [PyPI](https://pypi.org/project/TikTokLive/), [GitHub](https://github.com/isaackogan/TikTokLive)
- Euler API SDK (TS/Python, generated from OpenAPI). — [GitHub eulerstream/euler-api-sdk](https://github.com/eulerstream/euler-api-sdk)
- obs-websocket v5 protocol (RPC 1); obs-websocket-js 5.0.8. — [protocol.md](https://raw.githubusercontent.com/obsproject/obs-websocket/refs/heads/master/docs/generated/protocol.md), npm
- Liquidsoap 2.4.x (request.queue, fallback, output.url RTMP). — [liquidsoap.info](https://www.liquidsoap.info/doc-dev/cookbook.html), [opam 2.4.2](https://ocaml.org/p/liquidsoap/2.4.2/CHANGES.html)
- YouTube Live Streaming API, liveChatMessages.streamList (gRPC). — [Streaming Live Chat guide](https://developers.google.com/youtube/v3/live/streaming-live-chat)
- TikFinity (closed, freemium) as an off-the-shelf fallback or prototype. — [tikfinity.zerody.one](https://tikfinity.zerody.one)

### Inferences
- **AGPL implications:** if the router is offered as a network service to third parties, AGPL (TikTok libraries) requires releasing the source of the combined work. For a single creator's internal tool this matters less. A commercial SaaS should consider Euler's REST/WS (a vendor API, no AGPL linkage) or a clean-room client.
- **Reliability design:**
  - Run a supervisor with auto-reconnect and exponential backoff.
  - Use a health watchdog: no events for N minutes while the stream is live triggers a reconnect or a switch to the alternate source.
  - Persist dedupe IDs.
  - Keep a local "safe loop" so the RTMP output never drops even if the event source dies.
  - Alert on RTMP disconnect.
- **Costs (order of magnitude):**
  - Euler: $0 (Community, 25 WS / 2,500 req/day) or $50/mo (Business).
  - YouTube API: $0 within quota.
  - Headless CPU VPS: low tens of USD/month.
  - GPU VM (for an OBS-in-cloud stack): significantly more.
  - Restream: optional if self-teeing.
  - VPS prices are unverified; see Gaps.

### Gaps
- TikTokLiveJava / TikTokLiveSharp versions and licenses were not verified.
- VPS/GPU prices were not collected.
- GStreamer and Node+ffmpeg concat reference implementations were not reviewed.
