import ReviewsClient from "@/components/ReviewsClient";
import { serverApi } from "@/lib/server-api";
import type { Review } from "@/lib/types";
export default async function ReviewsPage() {
  return (
    <ReviewsClient initialReviews={await serverApi<Review[]>("/reviews")} />
  );
}
