-- Deletes the session reviews for good: the society decided to end them.
--
--   activity_sessions ──< session_talks ──< session_talk_speakers, session_talk_files
--                                        └─ session_reviews: dropped, with every review in it
--
-- Nothing refers to the table and, since the migration before, no function
-- reads it. Its triggers go with it, then the function only they used.
--
-- Who may read and write: the reviews were read and written only through the
-- service role, for the member who wrote them; nothing takes their place.

drop table public.session_reviews;
drop function public.session_reviews_kind_check();
