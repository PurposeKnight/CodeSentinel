import ReviewsClient from "@/components/ReviewsClient";
import { serverApi } from "@/lib/server-api";
import type { Review, User } from "@/lib/types";
export default async function DashboardPage() {
  const [reviews, user] = await Promise.all([
    serverApi<Review[]>("/reviews"),
    serverApi<User>("/auth/me"),
  ]);
  return (
    <ReviewsClient initialReviews={reviews} overview username={user.username} />
  );
}
