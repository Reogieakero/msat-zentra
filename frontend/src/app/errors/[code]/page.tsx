import { notFound } from "next/navigation";
import { StatusPage, type StatusVariant } from "@/components/errors/StatusPage";

const VALID: StatusVariant[] = ["401", "403", "404", "429", "500"];

export default async function ErrorCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  if (!VALID.includes(code as StatusVariant)) {
    notFound();
  }

  const preset = code as StatusVariant;

  if (preset === "401") {
    return <StatusPage code="401" backHref="/login" />;
  }

  return <StatusPage code={preset} />;
}
