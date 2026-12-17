import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { staggerContainer } from "@/lib/animations";

const enteredLists = new Set<string>();

interface StaggerListProps {
  /** Identifies the list for the session; its entrance plays once per id. */
  listId: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Container for `StaggerItem` rows. The entrance stagger plays only the first
 * time the list mounts in this session: replaying it after a back-navigation,
 * filter change or search just hides content that is already there.
 *
 * The check lives here, not in the page, because the list also remounts while
 * its page stays mounted (a skeleton or empty state takes its place).
 */
export function StaggerList({ listId, children, className }: StaggerListProps) {
  const [initial] = useState<"initial" | false>(() =>
    enteredLists.has(listId) ? false : "initial",
  );
  useEffect(() => {
    enteredLists.add(listId);
  }, [listId]);
  return (
    <motion.div
      className={className}
      variants={staggerContainer}
      initial={initial}
      animate="animate"
    >
      {children}
    </motion.div>
  );
}
