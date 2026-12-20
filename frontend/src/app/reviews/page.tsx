import ReviewsClient from "@/components/ReviewsClient";
import { serverApi } from "@/lib/server-api";
import type { Review } from "@/lib/types";
export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ queued?: string }>;
}) {
  const { queued } = await searchParams;
  return (
    <ReviewsClient
      initialReviews={await serverApi<Review[]>("/reviews")}
      queued={queued === "1"}
    />
  );
}
