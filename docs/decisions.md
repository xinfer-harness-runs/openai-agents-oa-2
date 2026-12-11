# Decisions

Decisions made while building, newest last. For each: the date, the decision, and the reason.

- 2026-12-11. Recognition and hints share rank and suit patterns so they agree on wild cards. When different ordinary combinations fit a lead, prefer the highest comparison rank and use pattern order for ties. Hints prefer long ordinary plays to conserve bombs.
- 2026-12-11. A giver releases the selected card immediately. The engine keeps double tribute offers aside until it knows both destinations, so card counts and the giver’s displayed card can update before the second offer.
- 2026-12-11. The in-memory store indexes random seat tokens separately from public table IDs. Built-in bots open loopback WebSockets and receive the same private views as people. Each pending seat has an absolute deadline, so a reconnect or another giver’s action preserves its remaining time.
- 2026-12-11. State messages include the resolved top reading, deadlines, revision, unassigned tribute offers and exchange completion time. These extra fields let every browser render the same hint, clock and tribute history after reconnecting.
- 2026-12-11. Test coverage combines Node and Chromium execution profiles mapped to the original TypeScript. The pass threshold uses Istanbul’s line counts for the entire product, including React.
- 2026-12-11. Card selections belong to the current hand and action. Another giver submitting a card, or a leader’s clock expiring, preserves the selection while the player still has the same decision and cards.
- 2026-12-11. Each table serializes its moves and commits a complete game snapshot before broadcasting. A hand is small, and a single snapshot preserves pending tribute and seat tokens together. On recovery the server starts a full clock for each pending seat.
- 2026-12-11. Group 2 requires sign-in for every ordinary table. The three-bot shortcut uses the account's display name. The former guest tests authenticate before checking their original table and protocol assertions.
- 2026-12-11. Invitation history counts successful emails per sender across tables. The sender's database row serializes the limit check. A completed rated match and all four rating changes commit in the same transaction as its final play.
- 2026-12-11. The lobby polls for seats every 800 ms and the home page checks invitations every three seconds. This lets an invitee find the table and both browsers enter the deal without requiring a seat connection in the lobby.
- 2026-12-11. Without an AI_MODEL setting the model seat uses the local fake. Configured Anthropic models only receive their own seat's view and a legal suggestion. Automated replies carry the observed revision so a late answer cannot act on a later turn.
- 2026-12-11. Store room voice with the private table's creation options. Older snapshots have voice off because those players joined before microphone consent existed. Relay binary frames on a separate same-port WebSocket using the seat token. The relay labels each frame with its sender's seat and skips all connections for that seat, including other tabs.
