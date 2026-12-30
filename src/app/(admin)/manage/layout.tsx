import { ManageTabs } from "@/components/manage/ManageTabs";

/** 운영자: what each generation's officers run the society with. Every page checks for an admin itself. */
export default function ManageLayout({ children }: LayoutProps<"/manage">) {
  return (
    <div className="site-container pt-8 max-sm:pt-5">
      <ManageTabs />
      <div className="pt-10 max-sm:pt-7">{children}</div>
    </div>
  );
}
