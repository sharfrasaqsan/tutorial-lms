"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card, Pagination } from "@/components/ui";
import { ClassRowCard, type ClassListItem } from "./ClassRowCard";

export function ClassesListView({
  classes,
  totalClasses,
  archivedCount,
  showArchived,
  currentPage,
  pageSize,
}: {
  classes: ClassListItem[];
  totalClasses: number;
  archivedCount: number;
  showArchived: boolean;
  currentPage: number;
  pageSize: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function handleToggleArchived(checked: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    if (checked) {
      params.set("showArchived", "1");
    } else {
      params.delete("showArchived");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-3">
      {archivedCount > 0 ? (
        <div className="flex items-center justify-end">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => handleToggleArchived(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Show archived ({archivedCount})</span>
          </label>
        </div>
      ) : null}

      {classes.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            All classes are currently archived. Toggle &ldquo;Show archived&rdquo;
            above to view or restore them.
          </p>
        </Card>
      ) : (
        classes.map((item) => <ClassRowCard key={item.id} item={item} />)
      )}

      {totalClasses > pageSize ? (
        <Card className="overflow-hidden p-0">
          <Pagination
            currentPage={currentPage}
            totalItems={totalClasses}
            pageSize={pageSize}
            itemLabel="classes"
          />
        </Card>
      ) : null}
    </div>
  );
}
