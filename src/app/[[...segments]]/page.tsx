import type { Metadata } from "next";
import { MarketPage } from "@/app/market-routes";
import { marketMetadata, type Props } from "@/app/market-routes";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { segments } = await params;
  return marketMetadata(segments, searchParams);
}
export default async function Page({ params, searchParams }: Props) {
  const { segments } = await params;
  return <MarketPage segments={segments} searchParams={searchParams}/>;
}
