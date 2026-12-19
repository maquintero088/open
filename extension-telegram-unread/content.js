(() => {
  const core = globalThis.TelegramUnreadCore;
  const panelId = "telegram-unread-chat-scroller";
  if (!core || document.getElementById(panelId)) {
    return;
  }

  const host = document.createElement("div");
  host.id = panelId;
  host.style.cssText =
    "all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;";
  const shadow = host.attachShadow({mode: "closed"});
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; color-scheme: light dark; }
    section { width: min(340px, calc(100vw - 32px)); box-sizing: border-box; padding: 14px;
      border: 1px solid #87909a; border-radius: 12px; background: Canvas; color: CanvasText;
      box-shadow: 0 4px 20px #0005; font: 14px/1.4 system-ui, sans-serif; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    p { margin: 0 0 10px; }
    .warning { color: #a33b00; }
    .controls { display: flex; gap: 8px; }
    button { border: 0; border-radius: 6px; padding: 7px 10px; background: #2481cc;
      color: white; font: inherit; cursor: pointer; }
    button:disabled { opacity: .5; cursor: default; }
    #stop { background: #666; }
    #status { margin: 10px 0 0; min-height: 1.4em; overflow-wrap: anywhere; }
  `;

  const section = document.createElement("section");
  section.setAttribute("aria-label", "Telegram unread chat scroller");
  const heading = document.createElement("h2");
  heading.textContent = "Unread chat scroller";
  const warning = document.createElement("p");
  warning.className = "warning";
  warning.textContent =
    "Opening chats and scrolling may mark messages as read and send read receipts.";
  const controls = document.createElement("div");
  controls.className = "controls";
  const start = document.createElement("button");
  start.type = "button";
  start.textContent = "I understand — Start";
  const stop = document.createElement("button");
  stop.id = "stop";
  stop.type = "button";
  stop.textContent = "Stop";
  stop.disabled = true;
  const status = document.createElement("p");
  status.id = "status";
  status.setAttribute("role", "status");
  status.textContent = "Scans the currently selected Telegram Web K chat folder.";
  controls.append(start, stop);
  section.append(heading, warning, controls, status);
  shadow.append(style, section);
  document.documentElement.append(host);

  let controller;
  let progress = {attempted: 0, visited: 0, failed: 0};

  function requestDebugger(type, data = {}) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({type, ...data}, (response) => {
          const error = chrome.runtime.lastError;
          if (error || !response?.ok) {
            const failure = new Error(error?.message ?? response?.error ?? "Chrome debugger input failed.");
            failure.fatal = true;
            reject(failure);
          } else {
            resolve();
          }
        });
      } catch (error) {
        error.fatal = true;
        reject(error);
      }
    });
  }

  function createAbortError() {
    const error = new Error("Scan stopped.");
    error.name = "AbortError";
    return error;
  }

  function getListRoot() {
    const sidebar = document.querySelector("#column-left");
    return core.findChatListScroller(sidebar ?? document.querySelector("#folders-container"));
  }

  function getRows() {
    return core.findChatRows(getListRoot());
  }

  function findChat(key) {
    return getRows().find((row) => core.getChatKey(row) === key) ?? null;
  }

  function adapter() {
    const isChatReady = (row) => {
      const key = core.getChatKey(row);
      const selectedRow = findChat(key);
      const center = document.querySelector("#column-center");
      return (
        core.isChatSelected(selectedRow, key, window.location.hash) &&
        Boolean(center?.querySelector(".bubbles")) &&
        Boolean(core.findMessageHistoryScroller(center))
      );
    };

    return {
      getRows,
      findChat,
      canOpenChat: (row) => Boolean(core.getChatClickPoint(row)),
      getChatLabel: core.getChatLabel,
      getUnreadMessageCount: (key) => {
        const row = findChat(key);
        return row ? core.getUnreadMessageCount(row) : null;
      },
      isChatUnread: (key) => {
        const row = findChat(key);
        return row ? core.isUnreadRow(row) : null;
      },
      resetList: () => core.resetListScroll(getListRoot()),
      openChat: (row, {signal} = {}) => {
        if (signal?.aborted) {
          throw createAbortError();
        }

        const point = core.getChatClickPoint(row);
        if (!point) {
          throw new Error("Could not find a safe, visible click point inside this chat row.");
        }
        return requestDebugger("telegram-unread:click", point);
      },
      isChatReady,
      waitForChatReady: (_row, {signal, timeoutMs}) =>
        core.waitFor(() => isChatReady(_row), {signal, timeoutMs}),
      scrollMessagesToBottom: () =>
        core.scrollMessageHistoryToBottom(document.querySelector("#column-center")),
      waitForScrollSettled: (_row, {signal}) => core.delay(350, signal),
      scrollList: () => core.scrollListStep(getListRoot()),
      waitForListUpdate: (options) => core.waitForListSettled(getRows, options),
    };
  }

  start.addEventListener("click", async () => {
    if (controller) {
      return;
    }

    controller = new AbortController();
    const scanController = controller;
    let debuggerSessionRequested = false;
    let scanFailed = false;
    progress = {attempted: 0, visited: 0, failed: 0};
    start.disabled = true;
    stop.disabled = false;
    status.textContent = "Scanning the chat list for unread chats…";

    try {
      debuggerSessionRequested = true;
      await requestDebugger("telegram-unread:attach");
      if (scanController.signal.aborted) {
        throw createAbortError();
      }

      const listReady = await core.waitFor(() => Boolean(getListRoot()), {
        signal: scanController.signal,
        timeoutMs: 10000,
      });
      if (!listReady) {
        status.textContent = "Telegram Web K chat list was not found. Open the chat list and try again.";
        return;
      }

      const result = await core.scanUnreadChats(adapter(), {
        signal: scanController.signal,
        onProgress: (nextProgress) => {
          progress = {...progress, ...nextProgress};
          if (nextProgress.phase === "discovery-start") {
            status.textContent = "Scanning the chat list for unread chats…";
          } else if (nextProgress.phase === "discovery-progress") {
            status.textContent = `Scanning list step ${nextProgress.pages}… ${nextProgress.discovered} unread chats found.`;
          } else if (nextProgress.phase === "discovery-done") {
            status.textContent = `Found ${nextProgress.discovered} unread chats. Preparing to open them…`;
          } else if (nextProgress.phase === "chat-start") {
            const label = nextProgress.label || "unread chat";
            status.textContent = `Opening ${nextProgress.attempted}/${nextProgress.total}: ${label.slice(0, 70)}…`;
          } else if (nextProgress.phase === "chat-scroll") {
            status.textContent = `Scrolling ${nextProgress.attempted}/${nextProgress.total}: pass ${nextProgress.scrollAttempt}/${nextProgress.maxScrollAttempts}…`;
          } else if (nextProgress.phase === "chat-failed" && nextProgress.reason) {
            status.textContent = `Could not confirm all unread messages were read: ${nextProgress.reason}.`;
          }
        },
      });

      status.textContent = result.complete
        ? `Finished: ${result.visited} chats confirmed read; ${result.failed} not confirmed.`
        : `Safety limit reached during discovery after ${result.pages} list steps. Confirmed ${result.visited} of ${progress.discovered ?? 0} discovered chats; ${result.failed} not confirmed. Start again to continue.`;
    } catch (error) {
      scanFailed = true;
      if (error?.name === "AbortError") {
        status.textContent = `Stopped: ${progress.visited} chats confirmed read; ${progress.failed} not confirmed.`;
      } else {
        const detail = String(error?.message ?? "Unexpected page error.").slice(0, 180);
        status.textContent = `Scan stopped: ${detail}`;
      }
    } finally {
      if (debuggerSessionRequested) {
        try {
          await requestDebugger("telegram-unread:detach");
        } catch (error) {
          if (!scanFailed) {
            const detail = String(error?.message ?? "unknown error").slice(0, 140);
            status.textContent = `Scan finished, but Chrome debugger could not detach: ${detail}`;
          }
        }
      }
      if (controller === scanController) {
        controller = undefined;
      }
      start.disabled = false;
      stop.disabled = true;
    }
  });

  stop.addEventListener("click", () => controller?.abort());
})();