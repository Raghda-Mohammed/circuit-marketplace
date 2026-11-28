import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketPage } from "@/app/market-routes";
import { marketMetadata, type Props } from "@/app/market-routes";

// Detail pages live outside the catch-all segment on purpose: there is no loading boundary above them, so a missing,
// draft, moderated or over-limit record produces a real HTTP 404 instead of a streamed soft 404.
export const dynamic = "force-dynamic";
type DetailProps = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Props["searchParams"];
};
async function segmentsOf(params: DetailProps["params"]) {
  const { locale, slug } = await params;
  if (locale !== "en" && locale !== "ar") notFound();
  return [locale, "products", slug];
}
export async function generateMetadata({
  params,
  searchParams,
}: DetailProps): Promise<Metadata> {
  return marketMetadata(await segmentsOf(params), searchParams);
}
export default async function Page({ params, searchParams }: DetailProps) {
  return (
    <MarketPage
      segments={await segmentsOf(params)}
      searchParams={searchParams}
    />
  );
}
