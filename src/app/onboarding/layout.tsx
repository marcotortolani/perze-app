import { SegmentIntlProvider } from "@/components/segment-intl-provider";

// PERF-04 — mensajes propios del onboarding sobre los de la raíz.
export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SegmentIntlProvider segment="onboarding">{children}</SegmentIntlProvider>;
}
