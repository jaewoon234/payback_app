// app/_layout.tsx
import { Slot } from "expo-router";
import React from "react";

export default function Layout() {
  // 아주 단순한 레이아웃: Slot만 렌더링
  return <Slot />;
}
