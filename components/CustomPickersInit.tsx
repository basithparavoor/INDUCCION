"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { bindInputsToCustomPickers, enhanceAllSelects } from "@/lib/custom-pickers";

export default function CustomPickersInit() {
  const pathname = usePathname();

  useEffect(() => {
    bindInputsToCustomPickers();
  }, []);

  useEffect(() => {
    enhanceAllSelects(document);
  }, [pathname]);

  return null;
}
