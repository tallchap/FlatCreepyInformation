import type { Metadata } from "next";
import data from "@/data/ai-risk-quotes.json";
import { AiRiskQuotes, type AiRiskData } from "@/components/ai-risk/ai-risk-quotes";

export const metadata: Metadata = {
  title: "What people say about AI extinction risk · Snippy",
  description: "Direct, first-person statements about AI existential risk, each linked to the exact clip in Snippy.",
};

export default function AiRiskPage() {
  return <AiRiskQuotes data={data as AiRiskData} />;
}
