import { PaperLinks } from "@/components/news/PaperLinks";
import { RecordList, RecordRow } from "@/components/profile/RecordRow";
import { Pill } from "@/components/ui/Pill";
import { formatNewsDate } from "@/lib/news/format-date";
import { newsHeading } from "@/lib/news/heading";
import type { NewsItem } from "@/lib/news/types";

/**
 * The papers or the awards on a profile, from the news they are in. A paper is
 * its title over its venue, an award its contest with the prize beside it.
 */
export function AchievementList({ items }: { items: NewsItem[] }) {
  return (
    <RecordList>
      {items.map((item) => {
        const { heading, detail } = newsHeading(item);
        const award = item.kind === "award";
        return (
          <RecordRow
            key={item.id}
            // To the month, as an AIKUTHON's.
            when={formatNewsDate(item.date?.slice(0, 7))}
            title={heading}
            below={award ? item.summary : detail}
            titleHref={item.linkUrl}
          >
            {award && detail ? <Pill>{detail}</Pill> : null}
            {/* On phones under the title, which needs the width. */}
            <PaperLinks
              title={heading}
              links={item.links}
              className="max-sm:mt-1 max-sm:w-full max-sm:pl-[4.75rem]"
            />
          </RecordRow>
        );
      })}
    </RecordList>
  );
}
