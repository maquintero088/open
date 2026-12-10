(() => {

  let alertStack;

  function showPageAlert(level, message, detail) {
    if (!alertStack?.isConnected) {
      const host = document.createElement("div");
      host.style.cssText = "all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: min(360px, calc(100vw - 32px));";
      alertStack = document.createElement("section");
      alertStack.setAttribute("aria-label", "LinkedIn Job Alerts messages");
      alertStack.style.cssText = "display: grid; gap: 8px; max-height: 50vh; overflow: auto;";
      host.attachShadow({mode: "closed"}).append(alertStack);
      document.documentElement.append(host);
    }

    const colors = {info: "#174ea6", warn: "#854d0e", error: "#991b1b"};
    const notice = document.createElement("div");
    notice.style.cssText = `display: flex; align-items: flex-start; gap: 12px; padding: 12px; border-radius: 8px; background: ${colors[level]}; color: white; font: 14px/1.4 system-ui, sans-serif;`;

    const text = document.createElement("div");
    text.setAttribute("role", level === "info" ? "status" : "alert");
    text.style.cssText = "flex: 1; min-width: 0; overflow-wrap: anywhere;";
    notice.append(text);

    const close = document.createElement("button");
    close.type = "button";
    close.setAttribute("aria-label", "Dismiss message");
    close.textContent = "?";
    close.style.cssText = "background: transparent; color: inherit; border: 0; cursor: pointer; font: 20px/1 system-ui, sans-serif;";
    close.addEventListener("click", () => notice.remove());
    notice.append(close);

    alertStack.prepend(notice);
    alertStack.scrollTop = 0;
    const detailText = detail instanceof Error ? detail.message : detail;
    text.textContent = detailText ? `${message} ${detailText}` : message;
  }

  const GMAIL_QUERY = "from:jobalerts-noreply@linkedin.com";
  const SEARCH_PREFIX = `#search/${GMAIL_QUERY}`;
  const RUN_KEY = `linkedin-job-alert-sequence:${window.location.pathname}`;
  const MAX_WAIT_MS = 30000;

  function isTargetSearch() {
    let hash;
    try {
      hash = decodeURIComponent(window.location.hash);
    } catch {
      hash = window.location.hash;
    }
    return hash === SEARCH_PREFIX;
  }

  function getEmailRows() {
    return [...document.querySelectorAll(".Cp tr.zA")];
  }

  function getLinkedInJobLinks() {
    return [...document.querySelectorAll('a[href*="jobcard_body"]')]
      .map((anchor) => anchor.href)
      .filter((href) => {
        try {
          const url = new URL(href);
          return (
            (url.hostname === "linkedin.com" ||
              url.hostname.endsWith(".linkedin.com")) &&
            decodeURIComponent(url.href).includes("jobcard_body")
          );
        } catch {
          return false;
        }
      });
  }

  function waitFor(predicate, timeoutMs = MAX_WAIT_MS) {
    return new Promise((resolve) => {
      const start = Date.now();
      const timer = window.setInterval(() => {
        if (predicate()) {
          window.clearInterval(timer);
          resolve(true);
        } else if (Date.now() - start >= timeoutMs) {
          window.clearInterval(timer);
          resolve(false);
        }
      }, 250);
    });
  }

  function waitForEmailRows(timeoutMs = MAX_WAIT_MS) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      let lastCount = 0;
      let stableSince = 0;
      const timer = window.setInterval(() => {
        const rows = getEmailRows();
        const now = Date.now();

        if (rows.length === 0) {
          lastCount = 0;
          stableSince = 0;
        } else if (rows.length !== lastCount) {
          lastCount = rows.length;
          stableSince = now;
        } else if (now - stableSince >= 500) {
          window.clearInterval(timer);
          resolve(rows);
          return;
        }

        if (now - start >= timeoutMs) {
          window.clearInterval(timer);
          reject(new Error("Timed out waiting for Gmail alert rows to finish loading."));
        }
      }, 150);
    });
  }

  function readSequenceState() {
    const stored = window.sessionStorage.getItem(RUN_KEY);
    return stored ? JSON.parse(stored) : null;
  }

  function saveSequenceState(state) {
    window.sessionStorage.setItem(RUN_KEY, JSON.stringify(state));
  }

  async function openEmailAt(index) {
    const rows = await waitForEmailRows();
    const row = rows[index];
    if (!row) {
      window.sessionStorage.removeItem(RUN_KEY);
      showPageAlert("info", `Finished opening ${index} LinkedIn alert emails.`);
      return;
    }

    const state = {index, status: "waiting-for-return"};
    saveSequenceState(state);
    const previousHash = window.location.hash;
    row.click();
    const opened = await waitFor(() => window.location.hash !== previousHash);
    if (!opened) {
      window.sessionStorage.removeItem(RUN_KEY);
      throw new Error(`Could not open LinkedIn alert email ${index + 1}.`);
    }
    showPageAlert(
      "info",
      `Opened alert email ${index + 1}. Return to the results list to open the next one.`,
    );
  }

  async function continueSequenceAfterReturn(event) {
    if (!isTargetSearch()) {
      return;
    }
    const previousHash = new URL(event.oldURL).hash;
    if (previousHash === window.location.hash) {
      return;
    }

    const state = readSequenceState();
    if (!state || state.status !== "waiting-for-return") {
      return;
    }

    state.status = "advancing";
    state.index += 1;
    saveSequenceState(state);
    await openEmailAt(state.index);
  }

  async function startSequence() {
    const state = readSequenceState();
    if (!state) {
      await openEmailAt(0);
    } else if (state.status === "waiting-for-return") {
      state.status = "advancing";
      state.index += 1;
      saveSequenceState(state);
      await openEmailAt(state.index);
    }
  }

  async function collectLinksFromEmail() {
    const emailReady = await waitFor(
      () =>
        document.querySelector(".adn") !== null ||
        getLinkedInJobLinks().length > 0,
    );
    if (!emailReady) {
      return;
    }

    const links = [...new Set(getLinkedInJobLinks())];
    if (links.length === 0) {
      return;
    }

    const result = await chrome.runtime.sendMessage({
      type: "OPEN_LINKEDIN_JOB_LINKS",
      links,
    });
    if (result?.error) {
      throw new Error(result.error);
    }
    showPageAlert("info", `Opened ${result.opened} LinkedIn job links from this email.`);
  }

  window.addEventListener("hashchange", (event) => {
    const task = isTargetSearch()
      ? continueSequenceAfterReturn(event)
      : collectLinksFromEmail();
    task.catch((error) => {
      showPageAlert("error", "Could not process the next Gmail view:", error);
    });
  });

  const task = isTargetSearch() ? startSequence() : collectLinksFromEmail();
  task.catch((error) => {
    showPageAlert("error", "LinkedIn job alert processing failed:", error);
  });
})();
