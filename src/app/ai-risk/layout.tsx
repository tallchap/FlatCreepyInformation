import { Instrument_Serif, Source_Serif_4 } from "next/font/google";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--risk-serif", display: "swap" });
const editorial = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--risk-editorial", display: "swap" });

export default function AiRiskLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${serif.variable} ${editorial.variable}`}>{children}</div>;
}
