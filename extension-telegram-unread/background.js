(() => {
  const attachedTabs = new Set();
  const messageTypes = new Set([
    "telegram-unread:attach",
    "telegram-unread:click",
    "telegram-unread:detach",
  ]);

  function getTelegramTabId(sender) {
    const urlValue = sender?.url ?? sender?.tab?.url;
    if (!Number.isInteger(sender?.tab?.id) || (sender.frameId ?? 0) !== 0) {
      return null;
    }

    try {
      const url = new URL(urlValue);
      return url.origin === "https://web.telegram.org" && /^\/k(?:\/|$)/.test(url.pathname)
        ? sender.tab.id
        : null;
    } catch {
      return null;
    }
  }

  function callDebugger(method, ...args) {
    return new Promise((resolve, reject) => {
      try {
        chrome.debugger[method](...args, (...result) => {
          const error = chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message));
          } else {
            resolve(result[0]);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async function sendMouseEvent(tabId, params) {
    await callDebugger("sendCommand", {tabId}, "Input.dispatchMouseEvent", params);
  }

  async function handleMessage(message, tabId) {
    if (message.type === "telegram-unread:attach") {
      if (!attachedTabs.has(tabId)) {
        await callDebugger("attach", {tabId}, "1.3");
        attachedTabs.add(tabId);
      }
      return;
    }

    if (message.type === "telegram-unread:detach") {
      if (attachedTabs.has(tabId)) {
        await callDebugger("detach", {tabId});
        attachedTabs.delete(tabId);
      }
      return;
    }

    if (!attachedTabs.has(tabId)) {
      throw new Error("The Telegram tab is not attached for this scan. Press Start again.");
    }

    const {x, y} = message;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 16384 || y > 16384) {
      throw new Error("Telegram did not provide a safe visible chat click target.");
    }

    await sendMouseEvent(tabId, {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      buttons: 0,
    });

    let clickError;
    try {
      await sendMouseEvent(tabId, {
        type: "mousePressed",
        x,
        y,
        button: "left",
        buttons: 1,
        clickCount: 1,
      });
    } catch (error) {
      clickError = error;
    }

    try {
      await sendMouseEvent(tabId, {
        type: "mouseReleased",
        x,
        y,
        button: "left",
        buttons: 0,
        clickCount: 1,
      });
    } catch (error) {
      clickError ??= error;
    }

    if (clickError) {
      throw clickError;
    }
  }

  chrome.debugger.onDetach.addListener((source) => {
    if (Number.isInteger(source?.tabId)) {
      attachedTabs.delete(source.tabId);
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!messageTypes.has(message?.type)) {
      return false;
    }

    const tabId = getTelegramTabId(sender);
    if (tabId === null) {
      sendResponse({ok: false, error: "Debugger input is restricted to the active Telegram Web K tab."});
      return false;
    }

    handleMessage(message, tabId).then(
      () => sendResponse({ok: true}),
      (error) => sendResponse({ok: false, error: error?.message ?? "Chrome debugger input failed."}),
    );
    return true;
  });
})();