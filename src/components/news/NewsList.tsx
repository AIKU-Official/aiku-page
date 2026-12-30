import { ManageButton } from "@/components/edit/ManageButton";
import { PaperLinks } from "@/components/news/PaperLinks";
import { PersonNames } from "@/components/projects/PersonName";
import { ArrowRightIcon, ArrowUpRightIcon } from "@/components/ui/icons";
import { Pill } from "@/components/ui/Pill";
import { formatNewsDate } from "@/lib/news/format-date";
import { newsHeading } from "@/lib/news/heading";
import { NEWS_KINDS, type NewsKind } from "@/lib/news/kinds";
import type { NewsItem } from "@/lib/types";

const kindToneClassName: Record<NewsKind, string | undefined> = {
  paper: "bg-green-100 text-green-800",
  award: "bg-green-500 text-aiku-black",
  notice: undefined,
};

/**
 * News in one card, a row each, the same on the home page, /news and
 * /publications: the date, what it is with a paper's venue or an award's prize
 * beside it, its title or contest, the members concerned with how many others
 * there were, and its link. A paper's title opens its own page, and its other
 * links are icons. A page of one kind only leaves the kind out.
 */
export function NewsList({
  items,
  showKind = true,
  onEdit,
}: {
  items: NewsItem[];
  showKind?: boolean;
  /** Opens an item's editor, on the page that keeps it and for those who may. */
  onEdit?: (item: NewsItem) => void;
}) {
  return (
    <ul className="divide-y divide-soft-line card">
      {items.map((item) => {
        const { heading, detail } = newsHeading(item);
        const external = item.linkUrl ? /^https?:\/\//i.test(item.linkUrl) : false;
        const newTab = external ? { target: "_blank", rel: "noreferrer" } : {};
        const LinkIcon = external ? ArrowUpRightIcon : ArrowRightIcon;
        return (
          <li
            key={item.id}
            className="grid grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-6 px-7 py-6 max-lg:grid-cols-1 max-lg:gap-2 max-sm:gap-1.5 max-sm:px-4 max-sm:py-4"
          >
            {item.date ? (
              <time dateTime={item.date} className="text-label text-green-700 tabular-nums">
                {formatNewsDate(item.date)}
              </time>
            ) : (
              <span aria-hidden="true" className="max-lg:hidden" />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                {showKind ? (
                  <Pill tone={kindToneClassName[item.kind]}>{NEWS_KINDS[item.kind]}</Pill>
                ) : null}
                {detail ? (
                  <span className="text-small font-semibold text-body">{detail}</span>
                ) : null}
                {onEdit ? (
                  <span className="-my-1 inline-flex">
                    <ManageButton
                      kind="edit"
                      label={`${heading} 수정`}
                      onClick={() => onEdit(item)}
                    />
                  </span>
                ) : null}
              </div>
              <h3 className="mt-2 break-words">
                {item.kind === "paper" && item.linkUrl ? (
                  <a href={item.linkUrl} {...newTab} className="underline-offset-4 hover:underline">
                    {heading}
                  </a>
                ) : (
                  heading
                )}
              </h3>
              {item.people.length ? (
                <p className="mt-1 text-small text-body">
                  <PersonNames people={item.people} />
                  {item.others ? ` 외 ${item.others}인` : null}
                </p>
              ) : null}
              {item.summary ? <p className="mt-1 text-muted">{item.summary}</p> : null}
            </div>
            {item.kind === "paper" ? (
              <PaperLinks title={heading} links={item.links} className="max-lg:mt-1" />
            ) : item.linkUrl ? (
              <a
                href={item.linkUrl}
                {...newTab}
                className="group inline-flex w-fit items-center gap-1.5 text-small font-semibold text-green-800"
              >
                {item.linkLabel || "보기"}
                <LinkIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
