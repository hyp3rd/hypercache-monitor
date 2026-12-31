"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCount } from "@/lib/format";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type ColumnDef,
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFns,
  globalFilteringFeature,
  type RowData,
  rowPaginationFeature,
  rowSortingFeature,
  sortFns,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";

// Declared once at module scope: TanStack Table derives its types from it,
// and a new object on every render would rebuild the table.
const features = tableFeatures({
  rowSortingFeature,
  // Global filtering is built on column filtering and needs it registered.
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
  filterFns,
});

export type DataTableColumn<TData extends RowData> = ColumnDef<
  typeof features,
  TData
>;

const PAGE_SIZE = 50;

/** A sortable, filterable table that pages through its rows in the browser. */
export function DataTable<TData extends RowData>({
  caption,
  columns,
  data,
  filterLabel = "Filter rows",
}: {
  /** Names the table for assistive technology. */
  caption: string;
  columns: DataTableColumn<TData>[];
  data: TData[];
  filterLabel?: string;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const table = useTable({
    features,
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    initialState: { pagination: { pageIndex: 0, pageSize: PAGE_SIZE } },
  });

  const rows = table.getRowModel().rows;
  const matching = table.getFilteredRowModel().rows.length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3 sm:px-5">
        <Input
          aria-label={filterLabel}
          placeholder={filterLabel}
          value={globalFilter}
          onChange={(event) => setGlobalFilter(event.target.value)}
          className="max-w-64"
        />
        {table.getPageCount() > 1 ? (
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground tabular text-[0.8125rem]">
              Page {table.state.pagination.pageIndex + 1} of{" "}
              {table.getPageCount()}, {formatCount(matching)} rows
            </p>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Next page"
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b text-left text-[0.8125rem]"
              >
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      aria-sort={
                        sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : undefined
                      }
                      className="text-muted-foreground px-3 py-2 font-normal first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5"
                    >
                      {header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="hover:text-foreground inline-flex items-center gap-1 rounded-sm"
                        >
                          <table.FlexRender header={header} />
                          {sorted === "asc" ? (
                            <ArrowUp
                              aria-hidden
                              className="size-3.5"
                            />
                          ) : sorted === "desc" ? (
                            <ArrowDown
                              aria-hidden
                              className="size-3.5"
                            />
                          ) : null}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="text-muted-foreground px-5 py-6"
                >
                  No row matches the filter.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b last:border-b-0"
                >
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="px-3 py-2 align-top first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5"
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
