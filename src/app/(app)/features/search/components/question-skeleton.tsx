import { Skeleton } from '@/app/(app)/shared/components/ui/skeleton';

export function QuestionSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading questions"
      className="border-primary/30 bg-primary/10 mt-3 flex flex-col gap-2 rounded-lg border p-3 max-md:py-2.5 md:gap-3 md:p-4 lg:mt-0 print:hidden"
      data-testid="question-skeleton"
    >
      <Skeleton className="h-6 w-3/4" />
      {[0, 1, 2].map((row) => (
        <Skeleton
          key={row}
          className="h-13 w-full rounded-lg bg-white max-md:hidden"
        />
      ))}
    </div>
  );
}
