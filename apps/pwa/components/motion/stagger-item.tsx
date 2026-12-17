import { useState } from "react";
import { motion } from "framer-motion";
import { STAGGER_LIMIT, staggerItem } from "@/lib/animations";

interface StaggerItemProps {
  /** Row position; only the value at mount decides whether the row animates. */
  index: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * A row inside a `staggerContainer` list.
 *
 * The variants are fixed at mount on purpose. Rows shift when items are added
 * above them, and dropping `variants` from a mounted row makes Framer Motion
 * animate it back to its initial `opacity: 0`, leaving a blank gap in the list.
 */
export function StaggerItem({ index, children, className }: StaggerItemProps) {
  const [variants] = useState(() =>
    index < STAGGER_LIMIT ? staggerItem : undefined,
  );
  return (
    <motion.div variants={variants} className={className}>
      {children}
    </motion.div>
  );
}
