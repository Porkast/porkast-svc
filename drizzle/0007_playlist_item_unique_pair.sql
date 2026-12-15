-- Allow a playlist to contain more than one episode.
-- The previous unique index on (playlist_id) alone limited every playlist to a single item.
-- Uniqueness is now enforced per (playlist_id, item_id) pair; primary key on id already
-- guarantees a deterministic item id per playlist.
-- Apply:
--   local:  wrangler d1 execute porkast-db --local --file=drizzle/0007_playlist_item_unique_pair.sql
--   remote: wrangler d1 execute porkast-db --remote --file=drizzle/0007_playlist_item_unique_pair.sql

DROP INDEX IF EXISTS `upi_idx_playlist_id`;--> statement-breakpoint
CREATE UNIQUE INDEX `upi_idx_playlist_id_item_id` ON `user_playlist_item` (`playlist_id`,`item_id`);
