import type { ReactNode } from "react";
import { Icon } from "@/app/icons";
import { useBrowserStore } from "@/features/folio/browserStore";
import { useFolioStore } from "@/features/folio/store";
import { useLayoutStore } from "@/features/layout/store";
import { useViewsStore } from "@/features/views/store";
import { noteTitle } from "@/lib/paths";
import { useTabsStore } from "./store";
import styles from "./TabStrip.module.css";

/**
 * The root of every trail, and the way Home: the Overview used to be reachable only by
 * closing every note (WP-3.10). Its accessible name is the Folio's, so the trail reads as one.
 */
export function HomeCrumb({ current }: { current: boolean }) {
  const folio = useFolioStore((s) => s.folio);
  const showOverview = useTabsStore((s) => s.showOverview);
  if (!folio) return null;
  return (
    <button
      type="button"
      className={styles.home}
      onClick={() => {
        // Home is the Overview: whatever has the centre gives it back.
        useViewsStore.getState().close();
        showOverview();
      }}
      aria-current={current ? "page" : undefined}
      aria-label={`Overview — ${folio.name}`}
      title={`Overview — ${folio.name}`}
      data-testid="home"
    >
      <Icon name="home" size={15} />
      <span className={styles.homeName}>{folio.name}</span>
    </button>
  );
}

/** One step of a trail after its root: a button when it leads somewhere, else only a name. */
export function Crumb({
  children,
  title,
  onClick,
}: {
  children: ReactNode;
  title?: string;
  onClick?: () => void;
}) {
  return (
    <span className={styles.crumb}>
      <span className={styles.sep} aria-hidden="true" />
      {onClick ? (
        <button type="button" className={styles.crumbButton} onClick={onClick} title={title}>
          {children}
        </button>
      ) : (
        <span>{children}</span>
      )}
    </span>
  );
}

/** `⌂ › folder › note` for the active tab; clicking a folder reveals it in the Browser. */
export function Breadcrumb() {
  const folio = useFolioStore((s) => s.folio);
  const active = useTabsStore((s) =>
    s.folioRoot ? (s.byFolio[s.folioRoot]?.active ?? null) : null,
  );
  const reveal = useBrowserStore((s) => s.reveal);
  const openPanel = useLayoutStore((s) => s.openPanel);

  if (!folio) return <span>Overview</span>;
  const parts = active ? active.split("/") : [];
  const folders = parts.slice(0, -1);
  const leaf = parts[parts.length - 1];
  return (
    <>
      <HomeCrumb current={!active} />
      {folders.map((name, i) => {
        const path = folders.slice(0, i + 1).join("/");
        return (
          <Crumb
            key={path}
            title={`Show ${name} in the Browser`}
            onClick={() => {
              reveal(`${path}/`);
              openPanel("left");
            }}
          >
            {name}
          </Crumb>
        );
      })}
      {leaf ? <Crumb>{noteTitle(leaf)}</Crumb> : null}
    </>
  );
}
