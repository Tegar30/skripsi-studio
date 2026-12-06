import AuthGuard from "@/components/AuthGuard";

export const instant = false;

export default function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <div className="min-h-dvh bg-canvas">{children}</div>
    </AuthGuard>
  );
}
