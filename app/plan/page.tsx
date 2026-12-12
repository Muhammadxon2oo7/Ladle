import type { Metadata } from "next";
import { PlanApp } from "./plan-app";

export const metadata: Metadata = {
  title: "Make a plan",
  description: "Turn your meal history into a corrected order for every kitchen, in your browser.",
};

export default function PlanPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:pt-12">
      <PlanApp />
    </div>
  );
}
