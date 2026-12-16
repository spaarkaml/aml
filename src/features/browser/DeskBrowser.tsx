import { useState } from "react";
import { BibleSection } from "./BibleSection";
import { BinderSection } from "./BinderSection";
import styles from "./rows.module.css";
import { ViewsSection } from "./ViewsSection";
import { WhiteboardsSection } from "./WhiteboardsSection";

/**
 * The Browser's first tab on the Desk (WP-5.12): what the Project has, in four sections that
 * fold, under a find field. Rows select, as cards do; the centre and the Context panel follow.
 */
export function DeskBrowser() {
  const [query, setQuery] = useState("");
  return (
    <div data-testid="desk-browser">
      <div style={{ padding: "var(--aml-space-1) var(--aml-space-2)" }}>
        <input
          type="search"
          className={styles.find}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Escape clears the find before it means anything to the Desk.
            if (e.key === "Escape" && query) {
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            }
          }}
          placeholder="Find in this Project"
          aria-label="Find in this Project"
          data-testid="browser-find"
        />
      </div>
      <BinderSection query={query} />
      <BibleSection query={query} />
      <WhiteboardsSection query={query} />
      <ViewsSection query={query} />
    </div>
  );
}
