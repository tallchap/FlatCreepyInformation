import { redirect } from "next/navigation";

// The quotes page moved under Resources; keep the preview links working.
export default function AiRiskRedirect() {
  redirect("/resources/quotes");
}
