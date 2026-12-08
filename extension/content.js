(() => {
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
      console.info(`Finished opening ${index} LinkedIn alert emails.`);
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
    console.info(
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
    console.info(`Opened ${result.opened} LinkedIn job links from this email.`);
  }

  window.addEventListener("hashchange", (event) => {
    const task = isTargetSearch()
      ? continueSequenceAfterReturn(event)
      : collectLinksFromEmail();
    task.catch((error) => {
      console.error("Could not process the next Gmail view:", error);
    });
  });

  const task = isTargetSearch() ? startSequence() : collectLinksFromEmail();
  task.catch((error) => {
    console.error("LinkedIn job alert processing failed:", error);
  });
})();
