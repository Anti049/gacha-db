[← Phase 12B — Desktop and mobile apps (Tauri)](18-phase-12b-desktop-and-mobile-apps.md) · [Contents](README.md) · [Phase 13 — Running it: backups, monitoring, patch days →](20-phase-13-running-it-backups-monitoring-patch.md)

# Phase 12C — Offline edits (queued)

**On this page:** [12C.1 What can change offline](#12c1-what-can-change-offline) · [12C.2 The outbox on the device](#12c2-the-outbox-on-the-device) · [12C.3 Server: row versions and the changes endpoint](#12c3-server-row-versions-and-the-changes-endpoint) · [12C.4 Sending changes and showing what happened](#12c4-sending-changes-and-showing-what-happened) · [12C.5 Tests](#12c5-tests) · [Done when](#done-when)

Phase 12C lets the offline app change your own data and sends the changes when the server is back (feature 101). Game data, HoYoLAB actions, admin data and AI stay online-only. Build it once 12B has been in use for a while: it only adds to 12B.

## 12C.1 What can change offline

| Data | Offline | When both sides changed it |
| --- | --- | --- |
| Wishlist (wanted, planned, with W-Engine) | Edit | The newest change wins, per agent |
| Goals | Add, edit, delete | The newest change wins, per goal; a delete beats an edit |
| Saved teams | Add, edit, delete | The newest change wins, per team; new teams from both sides are kept |
| Your synergy rules | Add, edit, delete | The newest change wins, per rule |
| Display settings | Edit | The newest change wins, per setting |

## 12C.2 The outbox on the device

Add to `offline.db`:

```sql
-- One row per offline change, sent in order when the server is reachable again.
CREATE TABLE outbox (
  id TEXT PRIMARY KEY,         -- UUID made on the device; the server uses it to apply each change once
  game TEXT NOT NULL,
  kind TEXT NOT NULL,          -- wishlist | goal | saved_team | rule | setting
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL,            -- put | delete
  body TEXT,                   -- the new row as JSON (null for delete)
  base_version INTEGER,        -- the row's version in the copy when it was edited (null for new rows)
  changed_at TEXT NOT NULL,    -- device clock, corrected by the server (12C.3)
  status TEXT NOT NULL DEFAULT 'pending', -- pending | applied | conflict | rejected
  result TEXT                  -- the server's answer, shown to you
);
```

Each offline edit writes an outbox row and patches the stored snapshot, so the screen shows the change at once; edited items carry a “not sent yet” mark. The controls 12B.7 disabled for these kinds of data come back on, and stay disabled for everything else.

## 12C.3 Server: row versions and the changes endpoint

- Add `version INTEGER NOT NULL DEFAULT 1` and `updated_at` to the user-owned tables (`wishlist`, `goals`, `saved_teams`, user-made `rules`, profile settings); every write increments `version`. The snapshot carries each row's version, so add these fields to its row types and bump `SNAPSHOT_SCHEMA`.
- `POST /api/app/changes` (device token) takes up to 200 outbox rows in order and answers each one: `applied` (with the new version), `conflict` (with the server's row and how it was resolved) or `rejected` (with the validation message).
- **Each change applies once.** Keep the ids seen in an `applied_changes` table for 30 days; a repeated id gets its first answer again, so a retry after a dropped connection never applies anything twice.
- **Conflicts.** If `base_version` equals the server's version, apply. Otherwise use the rule from 12C.1, comparing the change's time with the row's `updated_at`. Device clocks drift, so correct `changed_at` by the difference between the device clock and the handshake's `serverTime`.
- Applied changes emit the same `domain_events` as edits made on the web, so the engine refresh and alerts run as usual.

## 12C.4 Sending changes and showing what happened

- **Update** ([12B.7](18-phase-12b-desktop-and-mobile-apps.md#12b7-offline-mode-read-only)) sends the outbox first, then downloads the new copy; opening the live app does the same.
- The banner reports the result: “3 offline changes sent”, or “1 change conflicted: your Sunbringer goal was also changed on the web; the newer one was kept” with **View**.
- Rejected changes stay listed in Settings → This device → Offline changes, with **Retry** and **Discard**.

## 12C.5 Tests

- Sending the same batch twice applies it once, and changes apply in the order they were made.
- Each rule in 12C.1, including delete beats edit and new teams from both sides kept.
- Clock correction: a device clock 10 minutes fast does not let an older edit win.
- A rejected change does not block the changes after it.

## Done when

- [ ] Offline, adding an agent to the wishlist and saving a team show at once, marked not sent yet.
- [ ] Back online, Update sends both, they appear on the web, and sending again creates no duplicates.
- [ ] A goal changed on the web while the app was offline is resolved by the rule and reported in the banner.

---

[← Phase 12B — Desktop and mobile apps (Tauri)](18-phase-12b-desktop-and-mobile-apps.md) · [Contents](README.md) · [Phase 13 — Running it: backups, monitoring, patch days →](20-phase-13-running-it-backups-monitoring-patch.md)
