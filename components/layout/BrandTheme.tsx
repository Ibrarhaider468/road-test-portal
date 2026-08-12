import type { CSSProperties, ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";

const HEX = /^#([0-9a-fA-F]{6})$/;

export function BrandTheme({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const color = user?.company.brandPrimaryColor?.trim();
  const style: CSSProperties | undefined =
    color && HEX.test(color)
      ? ({ ["--color-primary" as string]: color.toUpperCase() } as CSSProperties)
      : undefined;

  return (
    <div className="min-h-screen" style={style}>
      {children}
    </div>
  );
}
