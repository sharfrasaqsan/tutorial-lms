"use client";

import { useState } from "react";
import { Card, paginateItems, Pagination } from "@/components/ui";
import { ClassRowCard, type ClassListItem } from "./ClassRowCard";

const CLASSES_PAGE_SIZE = 12;

export function ClassesListView({ classes }: { classes: ClassListItem[] }) {
  const [page, setPage] = useState(1);
  const pagedClasses = paginateItems(classes, page, CLASSES_PAGE_SIZE);

  return (
    <div className="flex flex-col gap-3">
      {pagedClasses.map((item) => (
        <ClassRowCard key={item.id} item={item} />
      ))}

      {classes.length > CLASSES_PAGE_SIZE ? (
        <Card className="overflow-hidden p-0">
          <Pagination
            currentPage={page}
            totalItems={classes.length}
            pageSize={CLASSES_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="classes"
          />
        </Card>
      ) : null}
    </div>
  );
}
