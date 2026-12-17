export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export interface PaginationParams {
  page: number;
  pageSize: number;
  q: string;
  from: number;
  to: number;
}

export function parsePaginationParams(
  searchParams: Record<string, string | string[] | undefined>,
  defaultPageSize: number = DEFAULT_PAGE_SIZE
): PaginationParams {
  const rawPage = Array.isArray(searchParams.page)
    ? searchParams.page[0]
    : searchParams.page;
  const rawSize = Array.isArray(searchParams.pageSize)
    ? searchParams.pageSize[0]
    : searchParams.pageSize;
  const rawQ = Array.isArray(searchParams.q)
    ? searchParams.q[0]
    : searchParams.q;

  const parsedPage = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const parsedSize = Number.parseInt(rawSize ?? String(defaultPageSize), 10);
  const clampedSize =
    Number.isFinite(parsedSize) && parsedSize >= 1
      ? Math.min(MAX_PAGE_SIZE, parsedSize)
      : Math.min(MAX_PAGE_SIZE, defaultPageSize);

  const q = (rawQ ?? "").trim();
  const from = (page - 1) * clampedSize;
  const to = from + clampedSize - 1;

  return { page, pageSize: clampedSize, q, from, to };
}
