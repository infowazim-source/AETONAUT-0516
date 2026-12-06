import React from "react";
import { Image, View } from "@react-pdf/renderer";
import { LOGO_DATA_URL } from "./logo-data";

/** Brand mark + the stacked brand name / tagline, used in every document header. */
export function BrandLockup({ children, size = 34 }: { children: React.ReactNode; size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Image src={LOGO_DATA_URL} style={{ width: size, height: size, marginRight: 8 }} />
      <View>{children}</View>
    </View>
  );
}
