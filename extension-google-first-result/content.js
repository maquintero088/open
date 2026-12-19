(() => {
  const search = new URL(window.location.href);
  const mode = search.searchParams.get("udm");
  if (
    search.pathname !== "/search" ||
    !search.searchParams.get("q")?.trim() ||
    search.searchParams.has("tbm") ||
    (mode !== null && mode !== "14") ||
    performance.getEntriesByType("navigation")[0]?.type === "back_forward"
  ) {
    return;
  }

  const adContainers =
    "#tads, #tadsb, #bottomads, #rhs, [data-text-ad], [data-ta-slot], [data-ad-client], [data-ad-slot]";
  const adPaths = /^\/(?:aclk|pagead|adurl)(?:\/|$)/;
  const googleAdHost = /(?:^|\.)(?:googleadservices\.com|doubleclick\.net|googlesyndication\.com)$/i;

  function findFirstOrganicResult() {
    for (const heading of document.querySelectorAll("#rso h3")) {
      const link = heading.closest("a[href]");
      if (!link || heading.closest(adContainers) || !heading.getClientRects().length) {
        continue;
      }

      let destination = new URL(link.href);
      if (destination.origin === search.origin && destination.pathname === "/url") {
        const target = destination.searchParams.get("q") || destination.searchParams.get("url");
        if (!target || !URL.canParse(target)) {
          continue;
        }
        destination = new URL(target);
      }

      if (
        ["https:", "http:"].includes(destination.protocol) &&
        destination.origin !== search.origin &&
        !googleAdHost.test(destination.hostname) &&
        !adPaths.test(destination.pathname)
      ) {
        return destination;
      }
    }
    return null;
  }

  const observer = new MutationObserver(openFirstResult);
  const timeout = window.setTimeout(() => observer.disconnect(), 5000);

  function openFirstResult() {
    const destination = findFirstOrganicResult();
    if (destination) {
      observer.disconnect();
      window.clearTimeout(timeout);
      window.location.assign(destination.href);
    }
  }

  observer.observe(document.documentElement, {childList: true, subtree: true});
  openFirstResult();
})();
