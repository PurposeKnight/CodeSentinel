import { notFound } from "next/navigation";
import ReviewReport from "@/components/ReviewReport";
import { serverApi } from "@/lib/server-api";
import type { Review } from "@/lib/types";
export default async function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^(?:[0-9a-f-]{36}|demo-[a-z0-9-]+|[\w.-]+~[\w.-]+~[1-9]\d*)$/i.test(id))
    notFound();
  let review: Review;
  try {
    review = await serverApi<Review>(`/reviews/${id}`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("(404)")) notFound();
    throw error;
  }
  return <ReviewReport initialReview={review} />;
}
