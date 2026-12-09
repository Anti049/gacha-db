-- Seed rules from the mockup, approved with origin 'guide'. Change or remove them on the Rules page (Phase 6).
-- Velina's Additional Ability turns Disorder into Vortex, so agents whose damage relies on triggering Disorder
-- lose value next to her. One tag rule covers every such agent; the tags below mark the known ones.
INSERT OR IGNORE INTO rules (game, kind, a, b, points, why, status, origin, quote, provenance) VALUES
 ('zzz', 'anti', '1561', 'needs:disorder', -18, 'Velina turns Disorder into Vortex, which Disorder-reliant agents lose', 'approved', 'guide', NULL,
  '{"source":"seed","fetchedAt":"2026-12-08T00:00:00.000Z","confidence":"community","url":"https://www.zzz-build.com/agents/velina/build"}');
--> statement-breakpoint
-- Remielle leads her teams so she can open with her EX Special Attack.
INSERT OR IGNORE INTO rules (game, kind, a, b, points, why, status, origin, quote, provenance) VALUES
 ('zzz', 'lead', '1581', NULL, 0, 'Remielle leads so she can open with her EX Special Attack', 'approved', 'guide', NULL,
  '{"source":"seed","fetchedAt":"2026-12-08T00:00:00.000Z","confidence":"community","url":"https://www.zzz-build.com/agents/remielle/build"}');
--> statement-breakpoint
-- Kafka (Shock) and Miyabi (Frost Disorder) depend on Disorder; tagged so the Velina rule applies to them.
INSERT OR IGNORE INTO character_tags (game, character_id, tag, origin, why) VALUES
 ('zzz', '1651', 'needs:disorder', 'guide', 'Kafka''s damage comes from triggering Disorder on Shocked enemies'),
 ('zzz', '1091', 'needs:disorder', 'guide', 'Miyabi''s Frost Frostbite builds toward Disorder bursts');
