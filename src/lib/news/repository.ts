import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { PublicRepository } from "@/lib/supabase/repository";

import type { NewsKind } from "./kinds";
import { mapNews } from "./mappers";
import type { NewsItem } from "./types";

/** Papers, awards and notices, as anyone may read them. */
export class NewsRepository extends PublicRepository {
  /** Newest first and the undated last (as `aiku news list`): of these kinds, or of every kind. */
  async list(kinds?: readonly NewsKind[]): Promise<NewsItem[]> {
    const query = this.items();
    return this.newestFirst(kinds ? query.in("kind", kinds) : query);
  }

  /** Those one member is on, in the same order. */
  async ofMember(memberId: string): Promise<NewsItem[]> {
    const ids = this.rows(
      await this.db.from("news_members").select("news_id").eq("member_id", memberId),
    ).map((row) => row.news_id);
    return ids.length ? this.newestFirst(this.items().in("id", ids)) : [];
  }

  private items() {
    return this.db
      .from("news")
      .select(`*, news_members(name, sort_order, ${PERSON_MEMBER_SELECT})`);
  }

  private async newestFirst(query: ReturnType<NewsRepository["items"]>): Promise<NewsItem[]> {
    const [rows, roots] = await Promise.all([
      query
        .order("published_on", { ascending: false, nullsFirst: false })
        .order("sort_order")
        .order("created_at", { ascending: false }),
      new AccessRepository().roots(),
    ]);
    return this.rows(rows).map((row) => mapNews(row, roots));
  }
}
