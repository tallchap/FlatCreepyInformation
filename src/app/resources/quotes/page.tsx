import type { Metadata } from "next";
import data from "@/data/ai-risk-quotes.json";
import { AiRiskQuotes, type AiRiskData } from "@/components/ai-risk/ai-risk-quotes";

export const metadata: Metadata = {
  title: "Quotes: what people say about AI extinction risk · Snippy",
  description: "Direct, first-person statements about AI existential risk from AI leaders, researchers, politicians and public figures, each playable as a snippet.",
};

export default function QuotesPage() {
  return <AiRiskQuotes data={data as AiRiskData} />;
}
