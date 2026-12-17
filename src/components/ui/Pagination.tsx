"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "./Button";

export interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange?: (page: number) => void;
  pageParam?: string;
  itemLabel?: string;
}

export function paginateItems<T>(
  items: readonly T[],
  currentPage: number,
  pageSize: number
): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function Pagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  pageParam = "page",
  itemLabel = "items",
}: PaginationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (totalItems <= pageSize) {
    return null;
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);

  function goToPage(nextPage: number) {
    if (onPageChange) {
      onPageChange(nextPage);
      return;
    }

    const params = new URLSearchParams(searchParams.toString());
    if (nextPage <= 1) {
      params.delete(pageParam);
    } else {
      params.set(pageParam, String(nextPage));
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <nav
      aria-label={`Pagination for ${itemLabel}`}
      className="flex flex-col gap-3 border-t border-line bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6"
    >
      <p className="text-xs font-medium text-muted sm:text-sm">
        Showing{" "}
        <span className="font-semibold text-ink">
          {startItem}–{endItem}
        </span>{" "}
        of <span className="font-semibold text-ink">{totalItems}</span>{" "}
        {itemLabel}
      </p>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Button
          variant="secondary"
          disabled={safePage <= 1}
          onClick={() => goToPage(safePage - 1)}
        >
          Previous
        </Button>

        <span className="px-2 text-xs font-medium text-muted sm:text-sm">
          Page <span className="font-semibold text-ink">{safePage}</span> of{" "}
          <span className="font-semibold text-ink">{totalPages}</span>
        </span>

        <Button
          variant="secondary"
          disabled={safePage >= totalPages}
          onClick={() => goToPage(safePage + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
